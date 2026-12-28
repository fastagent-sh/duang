import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, Pool } from "pg";
import type { Database } from "../lib/database";
import { errorFields, type ReportFailure } from "../lib/diagnostics";

// Any number the deployment does not use for another lock: it only has to be the same in every
// instance, so that two starting at once migrate one after the other.
const MIGRATION_LOCK = 4_208_771_963;

export interface Connections {
  readonly db: Database;
  /** Whether a query is answered within the time given. */
  answers(withinMs: number): Promise<boolean>;
  close(): Promise<void>;
}

export interface MigrationSpec {
  readonly migrationsFolder: string;
  readonly migrationsTable?: string;
}

/**
 * Whether the database answers a query within the time given. It uses a connection of its own,
 * and drops it at once when it does not answer, so a database that hangs holds nothing of the
 * pool's, which the requests being served need.
 */
export async function databaseAnswers(
  url: string,
  withinMs: number,
): Promise<boolean> {
  const client = new Client({
    connectionString: url,
    connectionTimeoutMillis: withinMs,
    query_timeout: withinMs,
  });
  client.on("error", () => {});
  try {
    await client.connect();
    await client.query("SELECT 1");
  } catch {
    // A connection that does not answer cannot be asked to end, so its socket is closed.
    client.connection.stream.destroy();
    return false;
  }
  await client.end().catch(() => {});
  return true;
}

/** One pool shared by every request, migrated before anything is served. */
export async function openConnections(
  url: string,
  migrations: string | readonly MigrationSpec[],
  report: ReportFailure,
): Promise<Connections> {
  const specs: readonly MigrationSpec[] =
    typeof migrations === "string"
      ? [{ migrationsFolder: migrations }]
      : migrations;
  const pool = new Pool({ connectionString: url });
  // An idle connection that drops is replaced by the pool; it must not crash the process.
  pool.on("error", (error) =>
    report("database_connection_error", errorFields(error)),
  );
  try {
    const client = await pool.connect();
    try {
      await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK]);
      try {
        const database = drizzle({ client });
        for (const spec of specs) {
          await migrate(database, {
            migrationsFolder: spec.migrationsFolder,
            ...(spec.migrationsTable !== undefined && {
              migrationsTable: spec.migrationsTable,
            }),
          });
        }
      } finally {
        await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK]);
      }
    } finally {
      client.release();
    }
  } catch (error) {
    await pool.end();
    throw error;
  }
  return {
    db: drizzle({ client: pool }),
    answers: (withinMs) => databaseAnswers(url, withinMs),
    close: () => pool.end(),
  };
}
