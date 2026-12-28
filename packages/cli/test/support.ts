import type { CredentialFile, Io } from "../src/io";
import { run } from "../src/run";

export interface Reply {
  readonly status: number;
  readonly body?: unknown;
  readonly headers?: Record<string, string>;
}

export interface Seen {
  readonly method: string;
  readonly url: string;
  readonly authorization: string | null;
  readonly redirect: Request["redirect"];
  /** The JSON the request carried, if any. */
  readonly body?: unknown;
}

/** A machine, and a server that answers as the test says. */
export class Machine {
  file: string | undefined;
  clock = 1_000_000;
  readonly seen: Seen[] = [];
  readonly opened: string[] = [];
  env: Record<string, string | undefined> = {
    DUANG_API_URL: "https://duang.test",
    NO_COLOR: "1",
  };
  tty = false;
  /**
   * Whether the command line asks for JSON, as a program that reads what a command writes does;
   * not at a terminal, where a person reads it.
   */
  asJson = true;
  stdin = "";
  files: Record<string, string> = {};
  failWrites = false;
  /** What the server says to each request, in order; a function decides by the request. */
  answers: (Reply | Error | ((seen: Seen) => Reply | Error))[] = [];
  /** If set, fires SIGINT during the Nth sleep (1-indexed). */
  interruptOnSleep?: number;
  /** Set to true when a sleep's AbortSignal was aborted (proving the timer was cancelled). */
  sleepAborted = false;
  /** Optional interactive Enter hook; when set, exposed as `io.waitForEnter`. */
  waitForEnter?: (signal?: AbortSignal) => Promise<boolean>;
  /** Optional home directory for skill sync/check tests. */
  homeDir?: string;
  /** Optional CLI version override for skill tests. */
  cliVersion?: string;
  /** Optional bundled skill files override for skill sync tests. */
  bundledSkill?: {
    readonly skillMd: string;
    readonly commandLineRefMd: string;
  };

  async command(...argv: string[]) {
    let stdout = "";
    let stderr = "";
    const credentials: CredentialFile = {
      read: async () => this.file,
      write: async (contents) => {
        if (this.failWrites) throw new Error("The disk is full");
        this.file = contents;
      },
    };
    let sleeps = 0;
    const listeners = new Map<"SIGINT" | "SIGTERM", Set<() => void>>();
    const io: Io = {
      env: this.env,
      stdout: {
        write: (text) => {
          stdout += text;
        },
        isTTY: this.tty,
      },
      stderr: {
        write: (text) => {
          stderr += text;
        },
        isTTY: this.tty,
      },
      fetch: async (input, init) => {
        const request = new Request(input, init);
        const text = await request.text();
        const seen: Seen = {
          method: request.method,
          url: request.url,
          authorization: request.headers.get("authorization"),
          redirect: request.redirect,
          ...(text === "" ? {} : { body: JSON.parse(text) }),
        };
        this.seen.push(seen);
        const next = this.answers.shift();
        const reply = typeof next === "function" ? next(seen) : next;
        if (reply === undefined) throw new Error("No answer was prepared");
        if (reply instanceof Error) throw reply;
        return new Response(
          reply.body === undefined ? null : JSON.stringify(reply.body),
          { status: reply.status, headers: reply.headers ?? {} },
        );
      },
      now: () => this.clock,
      sleep: async (milliseconds, signal) => {
        sleeps++;
        if (this.interruptOnSleep === sleeps) {
          for (const listener of listeners.get("SIGINT") ?? []) listener();
          this.sleepAborted = signal?.aborted === true;
          return;
        }
        this.clock += milliseconds;
      },
      credentials,
      open: async (url) => {
        this.opened.push(url);
        return { opened: true };
      },
      readText: async (source) => {
        if ("stdin" in source) return this.stdin;
        const text = this.files[source.file];
        if (text === undefined) throw new Error("No such file");
        return text;
      },
      writeText: async (file, contents) => {
        if (this.failWrites) throw new Error("The disk is full");
        this.files[file] = contents;
      },
      checkWritable: async (file) => {
        if (this.failWrites) throw new Error("The disk is full");
        if (file.startsWith("/nonexistent/"))
          throw new Error("ENOENT: no such directory");
      },
      cacheDir: () => "/virtual-cache",
      ...(this.homeDir === undefined
        ? {}
        : { homeDir: () => this.homeDir as string }),
      readFileIfExists: async (file) => this.files[file],
      ...(this.bundledSkill === undefined
        ? {}
        : { bundledSkill: async () => this.bundledSkill }),
      ...(this.cliVersion === undefined ? {} : { cliVersion: this.cliVersion }),
      hostname: () => "test-machine",
      onSignal: (signal, listener) => {
        let set = listeners.get(signal);
        if (set === undefined) {
          set = new Set();
          listeners.set(signal, set);
        }
        set.add(listener);
        return () => {
          set.delete(listener);
        };
      },
      ...(this.waitForEnter === undefined
        ? {}
        : { waitForEnter: this.waitForEnter }),
    };
    const exit = await run(
      this.asJson && !this.tty ? ["--json", ...argv] : argv,
      io,
    );
    return {
      exit,
      stdout,
      stderr,
      // biome-ignore lint/suspicious/noExplicitAny: a test reads whatever the command wrote.
      json: () => JSON.parse(stdout) as Record<string, any>,
      // biome-ignore lint/suspicious/noExplicitAny: a test reads structured errors written to stderr.
      errorJson: () => JSON.parse(stderr) as Record<string, any>,
    };
  }
}

export const ASKED: Reply = {
  status: 200,
  body: {
    device_code: "the-device-code",
    user_code: "ABCD2345",
    verification_uri: "https://duang.test/device",
    verification_uri_complete: "https://duang.test/device?user_code=ABCD2345",
    expires_in: 900,
    interval: 5,
  },
};

export const ISSUED: Reply = {
  status: 200,
  body: {
    access_token: "duang_the-key",
    token_type: "Bearer",
    key_id: "key-1",
    team_id: "team-1",
    team_name: "Acme",
  },
};

export const refusal = (error: string, status = 400): Reply => ({
  status,
  body: { error },
});
