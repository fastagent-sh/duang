import { spawn } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import {
  access,
  chmod,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir, hostname } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { StorageError } from "./credentials";
import type { CredentialFile, Io } from "./io";

const LOCK_TIMEOUT_MS = 5_000;
const STALE_LOCK_MS = 30_000;
const LOCK_RETRY_MIN_MS = 15;
const LOCK_RETRY_MAX_MS = 80;

/**
 * The credentials file in a directory only its user can enter, and written whole: to a file
 * beside it that is then renamed over it, so that a failure never leaves half of one. A file or
 * directory that others can read is not trusted, and nothing is written into it.
 */
export function credentialFile(
  directory: string,
  options?: {
    readonly lockTimeoutMs?: number;
    readonly staleLockMs?: number;
  },
): CredentialFile {
  const path = join(directory, "credentials.json");
  const lockPath = join(directory, "credentials.lock");
  const reclaimPath = join(directory, "credentials.lock.reclaim");
  const lockTimeoutMs = options?.lockTimeoutMs ?? LOCK_TIMEOUT_MS;
  const staleLockMs = options?.staleLockMs ?? STALE_LOCK_MS;
  const posix = process.platform !== "win32";

  async function refuseIfShared(target: string, mask: number, what: string) {
    if (!posix) return;
    const { mode, uid } = await stat(target);
    if (typeof process.getuid === "function" && uid !== process.getuid())
      throw new StorageError(`${what} is not yours`);
    if ((mode & mask) !== 0)
      throw new StorageError(
        `${what} can be read by others; run chmod to make it yours alone (${target})`,
      );
  }

  /** Serializes stale-lock reclamation so two waiters cannot unlink a lock freshly acquired by the other. */
  async function tryReclaimStaleLock(): Promise<boolean> {
    let handle: Awaited<ReturnType<typeof open>> | undefined;
    try {
      handle = await open(reclaimPath, "wx", 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") {
        const info = await stat(reclaimPath).catch(() => undefined);
        if (info !== undefined && Date.now() - info.mtimeMs >= staleLockMs) {
          await rm(reclaimPath, { force: true }).catch(() => undefined);
        }
      }
      return false;
    }
    try {
      await handle.close();
      handle = undefined;
      const info = await stat(lockPath).catch(() => undefined);
      if (info !== undefined && Date.now() - info.mtimeMs >= staleLockMs) {
        await rm(lockPath, { force: true }).catch(() => undefined);
        return true;
      }
      return false;
    } finally {
      if (handle !== undefined) await handle.close().catch(() => undefined);
      await rm(reclaimPath, { force: true }).catch(() => undefined);
    }
  }

  async function acquireLock(): Promise<() => Promise<void>> {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await refuseIfShared(directory, 0o077, "The credentials directory");
    const deadline = Date.now() + lockTimeoutMs;
    let delay = LOCK_RETRY_MIN_MS;
    for (;;) {
      try {
        const token = crypto.randomUUID();
        const handle = await open(lockPath, "wx", 0o600);
        try {
          await handle.writeFile(
            `${JSON.stringify({ pid: process.pid, token, at: Date.now() })}\n`,
            "utf8",
          );
        } catch (writeError) {
          await handle.close().catch(() => undefined);
          await rm(lockPath, { force: true }).catch(() => undefined);
          throw writeError;
        }
        await handle.close();
        return async () => {
          // Only unlink if the lock file still belongs to this acquisition token.
          const current = await readFile(lockPath, "utf8").catch(
            () => undefined,
          );
          if (current === undefined) return;
          try {
            const parsed = JSON.parse(current) as { token?: unknown };
            if (parsed.token !== token) return;
          } catch {
            return;
          }
          await rm(lockPath, { force: true }).catch(() => undefined);
        };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
          if (error instanceof StorageError) throw error;
          throw new StorageError("The credentials file could not be locked");
        }
        // Reclaim a lock left behind by a crashed process before giving up.
        try {
          const info = await stat(lockPath);
          if (Date.now() - info.mtimeMs >= staleLockMs) {
            if (await tryReclaimStaleLock()) continue;
          }
        } catch (statError) {
          if ((statError as NodeJS.ErrnoException).code === "ENOENT") continue;
        }
        if (Date.now() >= deadline) {
          throw new StorageError(
            "The credentials file is locked by another process; try again",
          );
        }
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay = Math.min(delay * 2, LOCK_RETRY_MAX_MS);
      }
    }
  }

  return {
    async read() {
      try {
        await refuseIfShared(directory, 0o077, "The credentials directory");
        await refuseIfShared(path, 0o077, "The credentials file");
        return await readFile(path, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT")
          return undefined;
        if (error instanceof StorageError) throw error;
        throw new StorageError("The credentials file could not be read");
      }
    },
    async write(contents) {
      const temporary = `${path}.${process.pid}.${crypto.randomUUID()}.tmp`;
      try {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        await refuseIfShared(directory, 0o077, "The credentials directory");
        const handle = await open(temporary, "w", 0o600);
        try {
          await handle.writeFile(contents, "utf8");
          await handle.sync();
        } finally {
          await handle.close();
        }
        if (posix) await chmod(temporary, 0o600);
        await rename(temporary, path);
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        if (error instanceof StorageError) throw error;
        throw new StorageError("The credentials file could not be written");
      }
    },
    async withLock(run) {
      const release = await acquireLock();
      try {
        return await run();
      } finally {
        await release();
      }
    },
  };
}

function configDirectory(env: NodeJS.ProcessEnv): string {
  if (env.DUANG_CONFIG_DIR) return env.DUANG_CONFIG_DIR;
  if (process.platform === "win32" && env.APPDATA)
    return join(env.APPDATA, "duang");
  return join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "duang");
}

/** Tries the browser the machine has; a machine with none, or over ssh, says so and goes on. */
function openInBrowser(
  url: string,
): Promise<{ opened: boolean; reason?: string }> {
  const [command, args]: [string, string[]] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url.replaceAll("&", "^&")]]
        : ["xdg-open", [url]];
  return new Promise((resolve) => {
    try {
      const child = spawn(command, args, { stdio: "ignore", detached: true });
      child.once("error", () =>
        resolve({ opened: false, reason: "No browser could be started here" }),
      );
      child.once("spawn", () => {
        child.unref();
        resolve({ opened: true });
      });
    } catch {
      resolve({ opened: false, reason: "No browser could be started here" });
    }
  });
}

let stdoutEpipeHandled = false;

export function nodeIo(): Io {
  const env = process.env;
  if (!stdoutEpipeHandled) {
    stdoutEpipeHandled = true;
    // Exit cleanly when a downstream pipe (e.g. `head`) closes stdout early.
    process.stdout.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EPIPE") process.exit(0);
      throw error;
    });
  }
  return {
    env,
    stdout: {
      write: (text) => void process.stdout.write(text),
      isTTY: process.stdout.isTTY === true,
    },
    stderr: {
      write: (text) => void process.stderr.write(text),
      isTTY: process.stderr.isTTY === true,
    },
    fetch: (input, init) => fetch(input, init),
    now: () => Date.now(),
    sleep: (milliseconds, signal) =>
      new Promise((resolve) => {
        if (signal?.aborted) {
          resolve();
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        }, milliseconds);
        signal?.addEventListener("abort", onAbort, { once: true });
      }),
    credentials: credentialFile(configDirectory(env)),
    open: openInBrowser,
    readText: async (source) => {
      if ("file" in source) return readFile(source.file, "utf8");
      const chunks: Buffer[] = [];
      for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
      return Buffer.concat(chunks).toString("utf8");
    },
    writeText: async (file, contents, options) => {
      if (options?.ensureDir === true) {
        await mkdir(dirname(file), { recursive: true });
      }
      await writeFile(file, contents, "utf8");
    },
    checkWritable: async (file) => {
      const parent = dirname(file);
      await access(parent, fsConstants.W_OK);
      const existing = await stat(file).catch(() => undefined);
      if (existing?.isDirectory()) {
        throw new Error(`${file} is a directory`);
      }
    },
    cacheDir: () => {
      const xdg = env.XDG_CACHE_HOME;
      if (xdg !== undefined && xdg !== "") return join(xdg, "duang");
      return join(homedir(), ".cache", "duang");
    },
    homeDir: homedir,
    readFileIfExists: async (file) => {
      try {
        return await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT")
          return undefined;
        throw error;
      }
    },
    bundledSkill: async () => {
      try {
        const skillDir = fileURLToPath(
          new URL("../../../skills/duang/", import.meta.url),
        );
        const [skillMd, commandLineRefMd] = await Promise.all([
          readFile(join(skillDir, "SKILL.md"), "utf8"),
          readFile(join(skillDir, "references", "command-line.md"), "utf8"),
        ]);
        return { skillMd, commandLineRefMd };
      } catch {
        return undefined;
      }
    },
    hostname,
    onSignal: (signal, listener) => {
      process.on(signal, listener);
      return () => {
        process.off(signal, listener);
      };
    },
    ...(process.stdin.isTTY === true
      ? {
          waitForEnter: (signal?: AbortSignal) =>
            new Promise<boolean>((resolve) => {
              if (signal?.aborted) {
                resolve(false);
                return;
              }
              const done = (pressed: boolean) => {
                process.stdin.off("data", onData);
                process.stdin.off("end", onEnd);
                process.stdin.off("close", onEnd);
                signal?.removeEventListener("abort", onAbort);
                process.stdin.pause();
                resolve(pressed);
              };
              const onData = (chunk: Buffer | string) => {
                const text =
                  typeof chunk === "string" ? chunk : chunk.toString("utf8");
                if (text.includes("\n") || text.includes("\r")) done(true);
              };
              const onEnd = () => done(false);
              const onAbort = () => done(false);
              process.stdin.on("data", onData);
              process.stdin.once("end", onEnd);
              process.stdin.once("close", onEnd);
              signal?.addEventListener("abort", onAbort, { once: true });
              process.stdin.resume();
            }),
        }
      : {}),
  };
}
