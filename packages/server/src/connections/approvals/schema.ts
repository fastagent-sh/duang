import { index, text } from "drizzle-orm/pg-core";
import { teamsSchema } from "../../lib/schemas";
import { timestamptz } from "../../lib/timestamptz";
import { organization, user } from "../../teams/schema";
import { connectionLinks } from "../links/schema";

// A member's approval of an OAuth provider while it is under way: from sending them to the
// provider until the provider sends them back, once. Only the state's hash is kept, so the
// address the provider was given cannot be rebuilt from the database. The verifier is kept as it
// is: on its own it is worth nothing without the code the provider returns to the member, and the
// deployment's client secret.
export const connectionApprovals = teamsSchema.table(
  "connection_approvals",
  {
    id: text("id").primaryKey(),
    stateHash: text("state_hash").notNull().unique(),
    linkId: text("link_id")
      .notNull()
      .references(() => connectionLinks.id, { onDelete: "cascade" }),
    teamId: text("team_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    codeVerifier: text("code_verifier").notNull(),
    createdAt: timestamptz("created_at").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    usedAt: timestamptz("used_at"),
  },
  (table) => [index("connection_approvals_link_id_idx").on(table.linkId)],
);
