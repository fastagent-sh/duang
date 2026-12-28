import { sql } from "drizzle-orm";
import { check, text, uniqueIndex } from "drizzle-orm/pg-core";
import { teamsSchema } from "../../lib/schemas";
import { timestamptz } from "../../lib/timestamptz";
import { organization } from "../../teams/schema";

// The address a member follows to add a connection. `token` is stored as it is, because the same
// pending link is handed out again; it opens nothing without a signed-in member of the team.
// `created_by` has no foreign key: a member who leaves does not take the team's history along.
export const connectionLinks = teamsSchema.table(
  "connection_links",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    teamId: text("team_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamptz("created_at").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    closedAt: timestamptz("closed_at"),
    connectionId: text("connection_id"),
    // Set when the link repairs a connection whose authorization stopped working, and absent when
    // it adds a new one. A repair names no connection of another team: it is checked when made.
    repairs: text("repairs"),
    // What the call that opened the link, or the latest that was sent to it, asked for, so that the
    // person who follows it can tell what their agent was doing. Absent for a link a member opened.
    wanted: text("wanted"),
  },
  (table) => [
    // One pending link per team, provider and thing it does (add, or repair one connection).
    uniqueIndex("connection_links_pending_key")
      .on(table.teamId, table.provider, sql`coalesce(${table.repairs}, '')`)
      .where(sql`${table.closedAt} is null`),
    check(
      "connection_links_closed_check",
      sql`(${table.closedAt} is null) = (${table.connectionId} is null)`,
    ),
  ],
);
