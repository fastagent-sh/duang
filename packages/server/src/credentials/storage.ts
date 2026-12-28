import { and, eq } from "drizzle-orm";
import type { Database } from "../lib/database";
import { secrets, teamDataKeys, teamOAuthApps } from "./schema";
import type {
  SecretStore,
  StoredDataKey,
  StoredSecret,
  StoredTeamOAuthApp,
} from "./secret-store";

// The driver hands back Node buffers; the core deals in plain byte arrays.
const bytes = (buffer: Buffer): Uint8Array<ArrayBuffer> =>
  new Uint8Array(buffer);

export function secretStorage(db: Database): SecretStore {
  async function dataKey(teamId: string): Promise<StoredDataKey | undefined> {
    const [row] = await db
      .select()
      .from(teamDataKeys)
      .where(eq(teamDataKeys.teamId, teamId));
    return row && { keyId: row.keyId, wrapped: bytes(row.wrapped) };
  }
  return {
    dataKey,
    async putDataKey(teamId, key) {
      await db
        .insert(teamDataKeys)
        .values({
          teamId,
          keyId: key.keyId,
          wrapped: Buffer.from(key.wrapped),
        })
        .onConflictDoNothing();
      const stored = await dataKey(teamId);
      if (stored === undefined) throw new Error("A data key was not stored");
      return stored;
    },
    async put(secret) {
      await db.insert(secrets).values({
        ref: secret.ref,
        teamId: secret.teamId,
        provider: secret.provider,
        scope: secret.scope,
        iv: Buffer.from(secret.iv),
        ciphertext: Buffer.from(secret.ciphertext),
        accessExpiresAt:
          secret.accessExpiresAt === undefined
            ? null
            : new Date(secret.accessExpiresAt),
      });
    },
    async get(teamId, ref): Promise<StoredSecret | undefined> {
      const [row] = await db
        .select()
        .from(secrets)
        .where(and(eq(secrets.ref, ref), eq(secrets.teamId, teamId)));
      return row && storedOf(row);
    },
    async delete(teamId, ref) {
      await db
        .delete(secrets)
        .where(and(eq(secrets.ref, ref), eq(secrets.teamId, teamId)));
    },
    // Its own transaction, held only for one request to the authorization server, which is
    // bounded by its timeout.
    renew(teamId, ref, work) {
      return db.transaction(async (tx) => {
        const mine = and(eq(secrets.ref, ref), eq(secrets.teamId, teamId));
        const [row] = await tx.select().from(secrets).where(mine).for("update");
        return work(row && storedOf(row), async (next) => {
          await tx
            .update(secrets)
            .set({
              iv: Buffer.from(next.iv),
              ciphertext: Buffer.from(next.ciphertext),
              accessExpiresAt:
                next.accessExpiresAt === undefined
                  ? null
                  : new Date(next.accessExpiresAt),
            })
            .where(mine);
        });
      });
    },
    async getOAuthApp(
      teamId: string,
      app: string,
    ): Promise<StoredTeamOAuthApp | undefined> {
      const [row] = await db
        .select()
        .from(teamOAuthApps)
        .where(
          and(eq(teamOAuthApps.teamId, teamId), eq(teamOAuthApps.app, app)),
        );
      return (
        row && {
          teamId: row.teamId,
          app: row.app,
          clientId: row.clientId,
          iv: bytes(row.iv),
          ciphertext: bytes(row.ciphertext),
        }
      );
    },
    async putOAuthApp(record: StoredTeamOAuthApp) {
      await db
        .insert(teamOAuthApps)
        .values({
          teamId: record.teamId,
          app: record.app,
          clientId: record.clientId,
          iv: Buffer.from(record.iv),
          ciphertext: Buffer.from(record.ciphertext),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [teamOAuthApps.teamId, teamOAuthApps.app],
          set: {
            clientId: record.clientId,
            iv: Buffer.from(record.iv),
            ciphertext: Buffer.from(record.ciphertext),
            updatedAt: new Date(),
          },
        });
    },
    async deleteOAuthApp(teamId: string, app: string) {
      await db
        .delete(teamOAuthApps)
        .where(
          and(eq(teamOAuthApps.teamId, teamId), eq(teamOAuthApps.app, app)),
        );
    },
  };
}

function storedOf(row: typeof secrets.$inferSelect): StoredSecret {
  return {
    ref: row.ref,
    teamId: row.teamId,
    provider: row.provider,
    scope: row.scope,
    iv: bytes(row.iv),
    ciphertext: bytes(row.ciphertext),
    ...(row.accessExpiresAt === null
      ? {}
      : { accessExpiresAt: row.accessExpiresAt.getTime() }),
  };
}
