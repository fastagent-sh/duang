import { index, text } from "drizzle-orm/pg-core";
import { teamsSchema } from "../../lib/schemas";
import { timestamptz } from "../../lib/timestamptz";
import { apikey } from "../schema";

// A team key that a person approved a device for, and whose it is. The key itself is an ordinary
// team key and is verified as one; this is what makes it a device key: who approved it, for which
// team, and what the device called itself.
//
// The person and the team are not references. A key's row is the only thing that ends this one
// (revoking the key deletes it), and what ends the key when its person leaves the team is the
// removal of their membership; a reference that deleted this row first would leave the key alive.
export const deviceKeys = teamsSchema.table(
  "device_keys",
  {
    keyId: text("key_id")
      .primaryKey()
      .references(() => apikey.id, { onDelete: "cascade" }),
    teamId: text("team_id").notNull(),
    userId: text("user_id").notNull(),
    // What the device called itself, as it said it.
    deviceLabel: text("device_label").notNull(),
    createdAt: timestamptz("created_at").defaultNow().notNull(),
  },
  (table) => [index("device_keys_member_idx").on(table.teamId, table.userId)],
);
