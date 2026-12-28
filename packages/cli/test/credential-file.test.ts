import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { Credentials, StorageError } from "../src/credentials";
import { credentialFile } from "../src/node";

async function directory() {
  return join(await mkdtemp(join(tmpdir(), "duang-cli-")), "duang");
}

test("what is kept is readable by its person alone, in a directory of their own", async () => {
  const where = await directory();
  const file = credentialFile(where);
  expect(await file.read()).toBeUndefined();
  await file.write('{"kept":true}');
  expect((await stat(where)).mode & 0o777).toBe(0o700);
  expect((await stat(join(where, "credentials.json"))).mode & 0o777).toBe(
    0o600,
  );
  expect(await file.read()).toBe('{"kept":true}');
  await file.write('{"kept":false}');
  expect(await readFile(join(where, "credentials.json"), "utf8")).toBe(
    '{"kept":false}',
  );
});

test("a file or directory others can read is not trusted, and nothing is written into it", async () => {
  const where = await directory();
  const file = credentialFile(where);
  await file.write("{}");
  await chmod(join(where, "credentials.json"), 0o644);
  await expect(file.read()).rejects.toBeInstanceOf(StorageError);

  await chmod(join(where, "credentials.json"), 0o600);
  await chmod(where, 0o755);
  await expect(file.read()).rejects.toBeInstanceOf(StorageError);
  await expect(file.write("{}")).rejects.toBeInstanceOf(StorageError);
});

test("concurrent credential updates serialize through the lock without losing writes", async () => {
  const where = await directory();
  const makeTicket = (id: string) => ({
    device_code: `dc_${id}`,
    user_code: `UC_${id}`,
    verification_uri: "https://api.duang.ai/device",
    verification_uri_complete: `https://api.duang.ai/device?code=UC_${id}`,
    expires_at: 9_000_000,
    interval: 5,
    next_check_at: 1_000_000,
    failures: 0,
  });
  const ids = Array.from({ length: 8 }, (_, index) => `t${index}`);
  await Promise.all(
    ids.map((id) =>
      new Credentials(credentialFile(where)).saveTicket(
        `https://origin-${id}.test`,
        `tk_${id}`,
        makeTicket(id),
      ),
    ),
  );
  const reader = new Credentials(credentialFile(where));
  for (const id of ids) {
    expect(
      await reader.ticket(`https://origin-${id}.test`, `tk_${id}`),
    ).toEqual(makeTicket(id));
  }
  await expect(stat(join(where, "credentials.lock"))).rejects.toMatchObject({
    code: "ENOENT",
  });
});

test("a stale lock is reclaimed while an active lock fails with StorageError after timeout", async () => {
  const where = await directory();
  await mkdir(where, { recursive: true, mode: 0o700 });
  const lockPath = join(where, "credentials.lock");

  // Fresh active lock blocks until lockTimeoutMs elapses.
  await writeFile(lockPath, '{"pid":999999}\n', { mode: 0o600 });
  const shortWait = credentialFile(where, {
    lockTimeoutMs: 60,
    staleLockMs: 60_000,
  });
  await expect(
    shortWait.withLock?.(async () => "never"),
  ).rejects.toBeInstanceOf(StorageError);

  // Stale lock (old mtime) is reclaimed and cleared on release.
  const past = new Date(Date.now() - 120_000);
  await utimes(lockPath, past, past);
  const result = await shortWait.withLock?.(async () => "acquired");
  expect(result).toBe("acquired");
  await expect(stat(lockPath)).rejects.toMatchObject({ code: "ENOENT" });
});

test("releasing a lock whose token was replaced does not unlink the new holder's lock", async () => {
  const where = await directory();
  const lockPath = join(where, "credentials.lock");
  const file = credentialFile(where);
  await file.withLock?.(async () => {
    // Simulate a slow holder whose lock was reclaimed and replaced by a new holder.
    await writeFile(
      lockPath,
      JSON.stringify({
        pid: 424242,
        token: "new-holder-token",
        at: Date.now(),
      }),
      { mode: 0o600 },
    );
  });
  const remaining = JSON.parse(await readFile(lockPath, "utf8")) as {
    token: string;
  };
  expect(remaining.token).toBe("new-holder-token");
});
