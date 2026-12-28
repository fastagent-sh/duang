import { sql } from "drizzle-orm";
import { bigint, check, index, text } from "drizzle-orm/pg-core";
import { teamsSchema } from "../../lib/schemas";
import { timestamptz } from "../../lib/timestamptz";

// Not Better Auth's: who created and who revoked a team's keys. It holds no foreign keys on
// purpose. A revoked key's row is gone, and the history must outlive the key and the people.
export const teamKeyEvents = teamsSchema.table(
  "team_key_events",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    teamId: text("team_id").notNull(),
    keyId: text("key_id").notNull(),
    keyName: text("key_name").notNull(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    happenedAt: timestamptz("happened_at").defaultNow().notNull(),
  },
  (table) => [
    index("team_key_events_key_id_idx").on(table.keyId),
    check(
      "team_key_events_action_check",
      sql`${table.action} in ('created', 'revoked')`,
    ),
  ],
);
