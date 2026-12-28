import { bytea, index, primaryKey, text } from "drizzle-orm/pg-core";
import { teamsSchema } from "../lib/schemas";
import { timestamptz } from "../lib/timestamptz";
import { organization } from "../teams/schema";

// Not Better Auth's. Ciphertext only: a team's data key sealed by a key the deployment holds
// outside the database, and the secrets sealed under it. A team's deletion removes both.
export const teamDataKeys = teamsSchema.table("team_data_keys", {
  teamId: text("team_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  keyId: text("key_id").notNull(),
  wrapped: bytea("wrapped").notNull(),
  createdAt: timestamptz("created_at").defaultNow().notNull(),
});

export const secrets = teamsSchema.table(
  "secrets",
  {
    ref: text("ref").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    scope: text("scope").notNull(),
    iv: bytea("iv").notNull(),
    ciphertext: bytea("ciphertext").notNull(),
    // Only an OAuth secret has one, and only when the server said when its access token ends.
    accessExpiresAt: timestamptz("access_expires_at"),
    createdAt: timestamptz("created_at").defaultNow().notNull(),
  },
  (table) => [index("secrets_team_id_idx").on(table.teamId)],
);

// Team-owned OAuth app credentials (BYO OAuth App) for providers with `clientOwnership: "team"`.
// `clientSecret` is envelope-encrypted under the team's data key, bound to `(teamId, app)`.
export const teamOAuthApps = teamsSchema.table(
  "team_oauth_apps",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    app: text("app").notNull(),
    clientId: text("client_id").notNull(),
    iv: bytea("iv").notNull(),
    ciphertext: bytea("ciphertext").notNull(),
    createdAt: timestamptz("created_at").defaultNow().notNull(),
    updatedAt: timestamptz("updated_at").defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.teamId, table.app] })],
);
