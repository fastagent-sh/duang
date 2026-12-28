import { and, eq } from "drizzle-orm";
import type { Database } from "../../lib/database";
import { TEAM_KEYS } from "../keys/configuration";
import { KEY_NAME_MAX } from "../keys/input";
import { teamKeyEvents } from "../keys/schema";
import { apikey, member, organization, user } from "../schema";
import type {
  DeviceKeyApproval,
  DeviceKeys,
  IssuedDeviceKey,
  KeyMaker,
} from "./device";
import { deviceKeys } from "./schema";

export function deviceKeyStorage(database: Database): DeviceKeys {
  return {
    async stands(keyId) {
      const [found] = await database
        .select({ membership: member.id, banned: user.banned })
        .from(deviceKeys)
        .leftJoin(
          member,
          and(
            eq(member.organizationId, deviceKeys.teamId),
            eq(member.userId, deviceKeys.userId),
          ),
        )
        .leftJoin(user, eq(user.id, deviceKeys.userId))
        .where(eq(deviceKeys.keyId, keyId))
        .limit(1);
      // The database ends a device key with its person's place in the team, so this is the
      // second check of a rule it already keeps, and the first for a ban.
      return (
        found === undefined || (found.membership !== null && !found.banned)
      );
    },
    async revoke(keyId) {
      return database.transaction(async (tx) => {
        const [found] = await tx
          .select({
            teamId: deviceKeys.teamId,
            userId: deviceKeys.userId,
            name: apikey.name,
          })
          .from(deviceKeys)
          .innerJoin(apikey, eq(apikey.id, deviceKeys.keyId))
          .where(eq(deviceKeys.keyId, keyId))
          .limit(1);
        if (found === undefined) return false;
        // The key's row is its record that it stands, and deleting it deletes this one too.
        await tx.delete(apikey).where(eq(apikey.id, keyId));
        await tx.insert(teamKeyEvents).values({
          teamId: found.teamId,
          keyId,
          keyName: found.name ?? "",
          actorId: found.userId,
          action: "revoked",
        });
        return true;
      });
    },
  };
}

/**
 * Makes the key a person's device is given: a team key that Better Auth checks, the record that it
 * is the device's, and the event that says who approved it, in one transaction. Better Auth
 * decides that the person may make a key for the team, as it does when they make one themselves,
 * and the database refuses a key for a person who is not in the team, so that removing them at the
 * same moment leaves no key behind.
 */
export async function issueDeviceKey(
  database: Database,
  authOn: (db: Database) => KeyMaker,
  approval: DeviceKeyApproval,
): Promise<IssuedDeviceKey> {
  const name = Array.from(approval.label).slice(0, KEY_NAME_MAX).join("");
  return database.transaction(async (tx) => {
    const key = await authOn(tx).api.createApiKey({
      body: {
        configId: TEAM_KEYS,
        organizationId: approval.teamId,
        name,
        userId: approval.userId,
      },
    });
    await tx.insert(deviceKeys).values({
      keyId: key.id,
      teamId: approval.teamId,
      userId: approval.userId,
      deviceLabel: approval.label,
    });
    await tx.insert(teamKeyEvents).values({
      teamId: approval.teamId,
      keyId: key.id,
      keyName: name,
      actorId: approval.userId,
      action: "created",
    });
    const [team] = await tx
      .select({ name: organization.name })
      .from(organization)
      .where(eq(organization.id, approval.teamId));
    return {
      keyId: key.id,
      secret: key.key,
      teamName: team?.name ?? "",
    };
  });
}
