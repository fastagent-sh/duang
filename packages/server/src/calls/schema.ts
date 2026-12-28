import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { callsSchema } from "../lib/schemas";
import { timestamptz } from "../lib/timestamptz";
import { organization } from "../teams/schema";

// A call as it was received and what became of it. It holds no input and no result content: those
// belong to the team and are kept elsewhere, for less time. `key_id` has no foreign key, like
// `created_by` elsewhere: a revoked key does not take the record of what it did along.
export const calls = callsSchema.table(
  "calls",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    keyId: text("key_id").notNull(),
    surface: text("surface").notNull(),
    target: jsonb("target").$type<unknown>().notNull(),
    metadata: jsonb("metadata").$type<Record<string, string>>().notNull(),
    idempotencyKey: text("idempotency_key"),
    idempotencyFingerprint: text("idempotency_fingerprint"),
    maxCost: bigint("max_cost", { mode: "number" }).notNull(),
    receivedAt: timestamptz("received_at").notNull(),
    finishedAt: timestamptz("finished_at"),
    // What the call is now, whole; `status_kind` repeats its kind so that calls can be found by it.
    status: jsonb("status").$type<unknown>().notNull(),
    statusKind: text("status_kind").notNull(),
    // Ephemeral continuation state for a `pending` async task; nulled on terminal transition.
    pendingTask: jsonb("pending_task").$type<unknown>(),
    revision: integer("revision").notNull(),
  },
  (table) => [
    // One call per team and key. A key outlives its window only until the next call that uses it.
    uniqueIndex("calls_idempotency_key")
      .on(table.teamId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    index("calls_team_id_received_at_idx").on(table.teamId, table.receivedAt),
    index("calls_status_kind_idx").on(table.statusKind, table.receivedAt),
    check(
      "calls_idempotency_check",
      sql`(${table.idempotencyKey} is null) = (${table.idempotencyFingerprint} is null)`,
    ),
    check("calls_revision_check", sql`${table.revision} > 0`),
  ],
);

// One try against one provider, in the order they were made. A row is stored before the request
// it describes is sent, so a row with no end is a request that may have gone out.
export const callAttempts = callsSchema.table(
  "call_attempts",
  {
    callId: text("call_id")
      .notNull()
      .references(() => calls.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    provider: text("provider").notNull(),
    operation: text("operation"),
    credential: jsonb("credential").$type<unknown>().notNull(),
    hold: bigint("hold", { mode: "number" }).notNull(),
    ignoredFilters: jsonb("ignored_filters").$type<string[]>(),
    startedAt: timestamptz("started_at").notNull(),
    end: jsonb("end").$type<unknown>(),
    settlement: jsonb("settlement").$type<unknown>(),
  },
  (table) => [
    primaryKey({ columns: [table.callId, table.position] }),
    // How a provider has served lately is read from its latest attempts that have ended.
    index("call_attempts_provider_ended_idx")
      .on(table.provider, table.startedAt.desc())
      .where(sql`${table.end} is not null`),
    check("call_attempts_hold_check", sql`${table.hold} >= 0`),
  ],
);
