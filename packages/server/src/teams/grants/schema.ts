import { sql } from "drizzle-orm";
import { bigint, check, index, text } from "drizzle-orm/pg-core";
import { teamsSchema } from "../../lib/schemas";
import { timestamptz } from "../../lib/timestamptz";

// Not Better Auth's: when an MCP client was approved for a team, and how that ended. A call is
// recorded under `grant:<id>`, and the approval it names is gone once it has ended, so this is
// what says whose it was and which client it was. It holds no foreign keys on purpose: the history
// must outlive the approval, the client and the people. The database writes it, so that nothing
// that ends an approval can leave it out, and refuses to change it.
export const grantEvents = teamsSchema.table(
  "mcp_grant_events",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    teamId: text("team_id").notNull(),
    grantId: text("grant_id").notNull(),
    // Whose approval it was.
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull(),
    clientName: text("client_name").notNull(),
    // Who ended it, when someone did: a person who left the team ended theirs by leaving, or were
    // removed by someone this record does not know.
    actorId: text("actor_id"),
    action: text("action").notNull(),
    happenedAt: timestamptz("happened_at").defaultNow().notNull(),
  },
  (table) => [
    index("mcp_grant_events_grant_id_idx").on(table.grantId),
    index("mcp_grant_events_team_id_idx").on(table.teamId),
    check(
      "mcp_grant_events_action_check",
      sql`${table.action} in ('approved', 'revoked', 'left')`,
    ),
  ],
);
