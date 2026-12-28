import { and, eq } from "drizzle-orm";
import type { Database } from "../../lib/database";
import { type AuthOn, sessionOf, translating } from "../acting-as-member";
import { type Auth, TEAM_KEYS } from "../auth";
import { deviceKeys } from "../devices/schema";
import { TeamError } from "../error";
import { apikey, user } from "../schema";
import type { CreatedTeamKey, TeamKey, TeamKeysPort } from "./key";
import { teamKeyEvents } from "./schema";

function keysOf(database: Database, teamId: string, keyId?: string) {
  return database
    .select({
      id: apikey.id,
      name: apikey.name,
      start: apikey.start,
      createdAt: apikey.createdAt,
      lastRequest: apikey.lastRequest,
      creatorId: teamKeyEvents.actorId,
      creatorName: user.name,
      deviceKey: deviceKeys.keyId,
    })
    .from(apikey)
    .leftJoin(
      teamKeyEvents,
      and(
        eq(teamKeyEvents.keyId, apikey.id),
        eq(teamKeyEvents.action, "created"),
      ),
    )
    .leftJoin(user, eq(user.id, teamKeyEvents.actorId))
    .leftJoin(deviceKeys, eq(deviceKeys.keyId, apikey.id))
    .where(
      and(
        eq(apikey.referenceId, teamId),
        eq(apikey.configId, TEAM_KEYS),
        keyId === undefined ? undefined : eq(apikey.id, keyId),
      ),
    );
}

function toKey(row: {
  id: string;
  name: string | null;
  start: string | null;
  createdAt: Date;
  lastRequest: Date | null;
  creatorId: string | null;
  creatorName: string | null;
  deviceKey: string | null;
}): TeamKey {
  return {
    id: row.id,
    name: row.name,
    kind: row.deviceKey === null ? "team" : "device",
    start: row.start,
    createdAt: row.createdAt,
    lastUsedAt: row.lastRequest,
    createdBy: row.creatorId
      ? { id: row.creatorId, name: row.creatorName }
      : null,
  };
}

async function findKey(database: Database, teamId: string, keyId: string) {
  const [row] = await keysOf(database, teamId, keyId);
  return row;
}

export function betterAuthKeys(
  database: Database,
  auth: Auth,
  authOn: AuthOn,
): TeamKeysPort {
  return {
    async create(actor, teamId, name): Promise<CreatedTeamKey> {
      return translating(async () => {
        const created = await database.transaction(async (tx) => {
          const key = await authOn(tx).api.createApiKey({
            body: { configId: TEAM_KEYS, organizationId: teamId, name },
            headers: sessionOf(actor),
          });
          await tx.insert(teamKeyEvents).values({
            teamId,
            keyId: key.id,
            keyName: name,
            actorId: actor.userId,
            action: "created",
          });
          return key;
        });
        const row = await findKey(database, teamId, created.id);
        if (!row) throw new Error("A key that was just created is missing");
        return { key: toKey(row), secret: created.key };
      });
    },
    async list(teamId) {
      const rows = await keysOf(database, teamId).orderBy(apikey.createdAt);
      return rows.map(toKey);
    },
    async rename(actor, teamId, keyId, name) {
      return translating(async () => {
        // Better Auth checks the key's team, which must agree with the selected team.
        if (!(await findKey(database, teamId, keyId)))
          throw new TeamError({ code: "not_found" });
        await auth.api.updateApiKey({
          body: { configId: TEAM_KEYS, keyId, name },
          headers: sessionOf(actor),
        });
        const renamed = await findKey(database, teamId, keyId);
        if (!renamed) throw new TeamError({ code: "not_found" });
        return toKey(renamed);
      });
    },
    async revoke(actor, teamId, keyId) {
      await translating(() =>
        database.transaction(async (tx) => {
          const [key] = await tx
            .select({ name: apikey.name })
            .from(apikey)
            .where(
              and(
                eq(apikey.id, keyId),
                eq(apikey.referenceId, teamId),
                eq(apikey.configId, TEAM_KEYS),
              ),
            );
          if (!key) throw new TeamError({ code: "not_found" });
          await authOn(tx).api.deleteApiKey({
            body: { configId: TEAM_KEYS, keyId },
            headers: sessionOf(actor),
          });
          await tx.insert(teamKeyEvents).values({
            teamId,
            keyId,
            keyName: key.name ?? "",
            actorId: actor.userId,
            action: "revoked",
          });
        }),
      );
    },
  };
}
