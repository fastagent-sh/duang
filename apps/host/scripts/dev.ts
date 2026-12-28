// Runs the host and the console's dev server together, with settings of its own that are made the
// first time and kept in .dev/, so that one command is all that is needed to work on the console.
// With `--server` only the host runs, so that its output is not mixed with the console's.
import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { buildHost } from "./build.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const folder = join(root, ".dev");
const HOST_ORIGIN = "http://localhost:3000";
const CONSOLE_ORIGIN = "http://localhost:5173";
const ADMIN = { email: "admin@example.test", password: "admin-password-123" };

/** The database the host works in, which is made if it is not there. */
async function ensureDatabase(url: string): Promise<void> {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  if (!/^[A-Za-z0-9_]+$/.test(name))
    throw new Error(`The database name "${name}" must be letters, digits or _`);
  const server = new URL(url);
  server.pathname = "/postgres";
  const client = new pg.Client({
    connectionString: server.toString(),
    connectionTimeoutMillis: 3000,
  });
  try {
    await client.connect();
  } catch (error) {
    client.on("error", () => {});
    throw new Error(
      `PostgreSQL cannot be reached at ${target.host} (${error instanceof Error ? error.message : error}).\n` +
        "Start one with `bun run dev:db-up`, or point DEV_DATABASE_URL at the one you have.",
    );
  }
  try {
    const found = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [name],
    );
    if (found.rowCount === 0) await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }
}

/** The secrets of this checkout, made once so that what was stored with them can still be read. */
function secrets(): Record<string, string> {
  const file = join(folder, "secrets");
  if (!existsSync(file)) {
    const random = () => randomBytes(32).toString("base64");
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      file,
      [
        `BETTER_AUTH_SECRET=${random()}`,
        `CREDENTIAL_KEYS=dev:${random()}`,
        `CURSOR_KEY=${random()}`,
        "",
      ].join("\n"),
    );
  }
  return Object.fromEntries(
    readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.includes("="))
      .map((line) => [
        line.slice(0, line.indexOf("=")),
        line.slice(line.indexOf("=") + 1),
      ]),
  );
}

const serverOnly = process.argv.includes("--server");
const databaseUrl =
  process.env.DEV_DATABASE_URL ??
  "postgres://postgres:postgres@127.0.0.1:5432/duang_dev";

try {
  await ensureDatabase(databaseUrl);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const bundle = await buildHost(join(folder, "host"));
const env = {
  PATH: process.env.PATH ?? "",
  ...secrets(),
  DATABASE_URL: databaseUrl,
  BETTER_AUTH_URL: HOST_ORIGIN,
  APP_ORIGIN: CONSOLE_ORIGIN,
  DATA_DIR: join(folder, "data"),
  ADMIN_EMAIL: ADMIN.email,
  ADMIN_PASSWORD: ADMIN.password,
};

console.log(
  `\n${serverOnly ? `Host     ${HOST_ORIGIN}` : `Console  ${CONSOLE_ORIGIN}`}\nSign in  ${ADMIN.email} / ${ADMIN.password}\nDatabase ${new URL(databaseUrl).pathname.slice(1)}\n`,
);

const children: ChildProcess[] = [
  spawn(process.execPath, ["--enable-source-maps", bundle], {
    env,
    stdio: "inherit",
  }),
  ...(serverOnly
    ? []
    : [
        spawn("bun", ["run", "dev"], {
          cwd: join(dirname(root), "web"),
          stdio: "inherit",
        }),
      ]),
];

let status: number | undefined;
function stop(code: number) {
  status ??= code;
  for (const child of children) child.kill("SIGTERM");
}
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => stop(0));

let running = children.length;
for (const child of children)
  child.once("exit", (code) => {
    stop(code ?? 1);
    if (--running === 0) process.exit(status);
  });
