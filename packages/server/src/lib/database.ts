import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

/** A database handle or a transaction on one; the caller decides which. */
export type Database = PgAsyncDatabase<PgQueryResultHKT>;
