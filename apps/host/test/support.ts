import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Everything the host needs to read its settings. */
export function hostEnv(databaseURL: string, dataDir: string) {
  return {
    DATABASE_URL: databaseURL,
    BETTER_AUTH_URL: "http://localhost:3000",
    APP_ORIGIN: "http://localhost:5173",
    BETTER_AUTH_SECRET: "integration-test-only-123456789012345678901",
    CREDENTIAL_KEYS: `k1:${btoa(String.fromCharCode(...new Uint8Array(32).fill(3)))}`,
    CURSOR_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(5))),
    PORT: "0",
    DATA_DIR: dataDir,
    ADMIN_EMAIL: "admin@example.test",
    ADMIN_PASSWORD: "the-administrators-password",
  };
}

export function dataDirectory(): Promise<string> {
  return mkdtemp(join(tmpdir(), "duang-host-"));
}
