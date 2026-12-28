import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import type { ReportFailure } from "../../src/lib/diagnostics";

const ADMIN_URL =
  process.env.TEST_DATABASE_URL ??
  "postgres://postgres:postgres@127.0.0.1:5432/postgres";
const MIGRATIONS = new URL("../../migrations", import.meta.url).pathname;

export interface TestDatabase {
  readonly url: string;
  drop(): Promise<void>;
}

/** A migrated database of its own, so tests share no rows and no rate limit counters. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `duang_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  const drop = async () => {
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.end();
  };
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(ADMIN_URL);
    url.pathname = `/${name}`;
    const client = new Client({ connectionString: url.toString() });
    await client.connect();
    try {
      await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS });
    } finally {
      await client.end();
    }
    return { url: url.toString(), drop };
  } catch (error) {
    await drop();
    throw error;
  }
}

/** One connection of its own to a test database, closed by whoever opened it. */
export async function connect(url: string) {
  const client = new Client({ connectionString: url });
  await client.connect();
  return { db: drizzle({ client }), close: () => client.end() };
}

/** Reports as a deployment does, so a failure in a test is as visible as in production. */
export const report: ReportFailure = (event, fields = {}) => {
  console.error(JSON.stringify({ event, ...fields }));
};
