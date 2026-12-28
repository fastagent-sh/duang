import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { RETENTION_MS } from "../calls/call-snapshot";
import type { ResultStore } from "../calls/result-store";

/**
 * Keeps each call's content as one file under its team's directory. Ids become base64url, which
 * has no separator and no dot, so no id names a path outside its directory. A file is written
 * whole or not at all, and is let go once the retention has passed.
 */
export function directoryResults(
  directory: string,
): ResultStore & { sweep(now?: number): Promise<void> } {
  const teamDirectory = (teamId: string) =>
    join(directory, Buffer.from(teamId).toString("base64url"));
  const fileOf = (teamId: string, callId: string) =>
    join(
      teamDirectory(teamId),
      `${Buffer.from(callId).toString("base64url")}.json`,
    );
  return {
    async put(teamId, callId, content) {
      const file = fileOf(teamId, callId);
      await mkdir(teamDirectory(teamId), { recursive: true });
      const partial = `${file}.${crypto.randomUUID()}.partial`;
      await writeFile(partial, JSON.stringify(content));
      await rename(partial, file);
    },
    async get(teamId, callId) {
      try {
        return JSON.parse(await readFile(fileOf(teamId, callId), "utf8"));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT")
          return undefined;
        throw error;
      }
    },
    async sweep(now = Date.now()) {
      const teams = await readdir(directory).catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
        throw error;
      });
      for (const team of teams)
        for (const name of await readdir(join(directory, team))) {
          const file = join(directory, team, name);
          // A partial file outlives its write only when the process stopped during it.
          if ((await stat(file)).mtimeMs <= now - RETENTION_MS)
            await rm(file, { force: true });
        }
    },
  };
}
