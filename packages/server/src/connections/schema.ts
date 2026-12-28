import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  unique,
} from "drizzle-orm/pg-core";
import { teamsSchema } from "../lib/schemas";
import { timestamptz } from "../lib/timestamptz";
import { organization } from "../teams/schema";

// A team's connections to one provider. The row exists so that creating a connection and choosing
// the default change under one revision, which a save only advances from the revision it loaded.
// `default_id` has no foreign key: it may name a deleted connection on purpose, so that deleting an
// account never silently selects another.
export const connectionSets = teamsSchema.table(
  "connection_sets",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    defaultId: text("default_id"),
    revision: integer("revision").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.teamId, table.provider] }),
    check("connection_sets_revision_check", sql`${table.revision} > 0`),
  ],
);

// Rows are tombstoned, not removed, so receipts and the event history keep naming the connection.
// `created_by` has no foreign key: a member who leaves does not take the team's connections along.
export const connections = teamsSchema.table(
  "connections",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id").notNull(),
    provider: text("provider").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    secretRef: text("secret_ref").notNull(),
    expiresAt: timestamptz("expires_at"),
    accountSubject: text("account_subject"),
    accountLabel: text("account_label"),
    accountAvatar: text("account_avatar"),
    scopes: text("scopes").array(),
    state: text("state").notNull(),
    stateReason: text("state_reason"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamptz("created_at").notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.teamId, table.provider],
      foreignColumns: [connectionSets.teamId, connectionSets.provider],
    }).onDelete("cascade"),
    index("connections_team_id_provider_idx").on(table.teamId, table.provider),
    check("connections_kind_check", sql`${table.kind} in ('api_key', 'oauth')`),
    check(
      "connections_state_check",
      sql`${table.state} in ('active', 'needs_authorization', 'deleted')`,
    ),
    check(
      "connections_state_reason_check",
      sql`(${table.state} = 'needs_authorization') = (${table.stateReason} is not null)`,
    ),
    check(
      "connections_account_check",
      sql`(${table.accountSubject} is null) = (${table.accountLabel} is null)`,
    ),
    check(
      "connections_oauth_check",
      sql`(${table.kind} = 'oauth') = (${table.scopes} is not null)`,
    ),
  ],
);

// Not Better Auth's: who changed a team's connections, and how. Like `team_key_events` it has no
// foreign keys and cannot be edited. A connection event never holds authorization material.
export const connectionEvents = teamsSchema.table(
  "connection_events",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    teamId: text("team_id").notNull(),
    provider: text("provider").notNull(),
    connectionId: text("connection_id").notNull(),
    kind: text("kind").notNull(),
    actorKind: text("actor_kind").notNull(),
    actorId: text("actor_id"),
    defaultId: text("default_id"),
    revision: integer("revision").notNull(),
    reason: text("reason"),
    happenedAt: timestamptz("happened_at").notNull(),
  },
  (table) => [
    unique("connection_events_team_id_provider_revision_key").on(
      table.teamId,
      table.provider,
      table.revision,
    ),
    index("connection_events_connection_id_idx").on(table.connectionId),
    check(
      "connection_events_kind_check",
      sql`${table.kind} in ('added', 'renamed', 'authorized', 'deleted', 'default_changed', 'authorization_failed')`,
    ),
    check(
      "connection_events_actor_check",
      sql`(${table.actorKind} = 'member') = (${table.actorId} is not null) and ${table.actorKind} in ('member', 'provider')`,
    ),
  ],
);
