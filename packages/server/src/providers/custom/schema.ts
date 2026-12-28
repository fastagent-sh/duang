import { sql } from "drizzle-orm";
import { check, jsonb, primaryKey, text } from "drizzle-orm/pg-core";
import { teamsSchema } from "../../lib/schemas";
import { timestamptz } from "../../lib/timestamptz";
import { organization } from "../../teams/schema";

// A team's own providers, kept as what the member registered. Each is built again when read, so
// the compiler of the day checks it. The name is unique within a team only: another team may use
// it. `created_by` has no foreign key, like the other team assets.
export const customProviders = teamsSchema.table(
  "custom_providers",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    baseUrl: text("base_url").notNull(),
    fields: jsonb("fields").$type<string[]>(),
    inject: jsonb("inject").$type<unknown[]>().notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamptz("created_at").notNull(),
    // The operations last imported from an OpenAPI document, as the engine read them, or none.
    // `operations_id` is new for each import, so what was built of one is known by it.
    operations: jsonb("operations").$type<unknown[]>(),
    operationsId: text("operations_id"),
    operationsImportedAt: timestamptz("operations_imported_at"),
  },
  (table) => [
    primaryKey({ columns: [table.teamId, table.name] }),
    // An import is all three, or there is none.
    check(
      "custom_providers_operations_check",
      sql`(${table.operations} is null) = (${table.operationsId} is null) and (${table.operations} is null) = (${table.operationsImportedAt} is null)`,
    ),
  ],
);
