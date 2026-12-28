import { and, eq } from "drizzle-orm";
import type { Database } from "../lib/database";
import {
  type AuthorizationFailure,
  type Connection,
  type ConnectionChange,
  ConnectionSet,
} from "./connection";
import { connectionEvents, connectionSets, connections } from "./schema";
import { ConnectionConflict, type ConnectionStore } from "./store";

type Row = typeof connections.$inferSelect;

const FAILURES: readonly string[] = [
  "credential_refused",
  "authorization_revoked",
  "missing_scopes",
] satisfies AuthorizationFailure[];

function failure(reason: string | null): AuthorizationFailure {
  if (reason === null || !FAILURES.includes(reason))
    throw new Error("Invalid stored authorization failure");
  return reason as AuthorizationFailure;
}

function toConnection(row: Row): Connection {
  const account =
    row.accountSubject === null || row.accountLabel === null
      ? undefined
      : {
          subject: row.accountSubject,
          label: row.accountLabel,
          ...(row.accountAvatar === null ? {} : { avatar: row.accountAvatar }),
        };
  const common = {
    secretRef: row.secretRef,
    ...(row.expiresAt === null ? {} : { expiresAt: row.expiresAt.getTime() }),
  };
  let authorization: Connection["authorization"];
  if (row.kind === "api_key") {
    authorization = {
      kind: "api_key",
      ...common,
      ...(account === undefined ? {} : { account }),
    };
  } else if (row.kind === "oauth" && account && row.scopes) {
    authorization = { kind: "oauth", ...common, account, scopes: row.scopes };
  } else {
    throw new Error("Invalid stored connection");
  }
  let state: Connection["state"];
  switch (row.state) {
    case "active":
    case "deleted":
      state = { kind: row.state };
      break;
    case "needs_authorization":
      state = {
        kind: "needs_authorization",
        reason: failure(row.stateReason),
      };
      break;
    default:
      throw new Error("Invalid stored connection state");
  }
  return {
    id: row.id,
    teamId: row.teamId,
    provider: row.provider,
    name: row.name,
    authorization,
    createdBy: row.createdBy,
    createdAt: row.createdAt.getTime(),
    state,
  };
}

function toRow(connection: Connection) {
  const { authorization, state } = connection;
  const account = authorization.account;
  return {
    name: connection.name,
    kind: authorization.kind,
    secretRef: authorization.secretRef,
    expiresAt:
      authorization.expiresAt === undefined
        ? null
        : new Date(authorization.expiresAt),
    accountSubject: account?.subject ?? null,
    accountLabel: account?.label ?? null,
    accountAvatar: account?.avatar ?? null,
    scopes: authorization.kind === "oauth" ? [...authorization.scopes] : null,
    state: state.kind,
    stateReason: state.kind === "needs_authorization" ? state.reason : null,
  };
}

export function connectionStorage(db: Database): ConnectionStore {
  // The set and its connections are read at one point in time: a save between two reads would
  // leave a default that names a connection the other read did not see.
  const snapshot = <T>(read: (tx: Database) => Promise<T>) =>
    db.transaction(read, { isolationLevel: "repeatable read" });

  return {
    load(teamId, provider) {
      return snapshot(async (tx) => {
        const [set] = await tx
          .select()
          .from(connectionSets)
          .where(
            and(
              eq(connectionSets.teamId, teamId),
              eq(connectionSets.provider, provider),
            ),
          );
        if (!set) return ConnectionSet.empty(teamId, provider);
        const rows = await tx
          .select()
          .from(connections)
          .where(
            and(
              eq(connections.teamId, teamId),
              eq(connections.provider, provider),
            ),
          )
          .orderBy(connections.createdAt, connections.id);
        return ConnectionSet.restore({
          teamId,
          provider,
          entries: rows.map(toConnection),
          defaultId: set.defaultId ?? undefined,
          revision: set.revision,
        });
      });
    },

    list(teamId) {
      return snapshot(async (tx) => {
        const sets = await tx
          .select()
          .from(connectionSets)
          .where(eq(connectionSets.teamId, teamId));
        const rows = await tx
          .select()
          .from(connections)
          .where(eq(connections.teamId, teamId))
          .orderBy(connections.createdAt, connections.id);
        return sets.map((set) =>
          ConnectionSet.restore({
            teamId,
            provider: set.provider,
            entries: rows
              .filter((row) => row.provider === set.provider)
              .map(toConnection),
            defaultId: set.defaultId ?? undefined,
            revision: set.revision,
          }),
        );
      });
    },

    async providerOf(teamId, connectionId) {
      const [row] = await db
        .select({ provider: connections.provider })
        .from(connections)
        .where(
          and(eq(connections.id, connectionId), eq(connections.teamId, teamId)),
        );
      return row?.provider;
    },

    async save(change: ConnectionChange) {
      const { event, set: next } = change;
      const defaultId = event.defaultId ?? null;
      const entry = next.entries.find((item) => item.id === event.connectionId);
      if (entry === undefined)
        throw new Error("A change names a connection it does not hold");
      await db.transaction(async (tx) => {
        if (event.revision === 1) {
          const created = await tx
            .insert(connectionSets)
            .values({
              teamId: event.teamId,
              provider: event.provider,
              defaultId,
              revision: 1,
            })
            .onConflictDoNothing()
            .returning({ revision: connectionSets.revision });
          if (created.length === 0) throw new ConnectionConflict();
        } else {
          const advanced = await tx
            .update(connectionSets)
            .set({ defaultId, revision: event.revision })
            .where(
              and(
                eq(connectionSets.teamId, event.teamId),
                eq(connectionSets.provider, event.provider),
                eq(connectionSets.revision, event.revision - 1),
              ),
            )
            .returning({ revision: connectionSets.revision });
          if (advanced.length === 0) throw new ConnectionConflict();
        }
        if (event.kind === "added") {
          await tx.insert(connections).values({
            id: entry.id,
            teamId: entry.teamId,
            provider: entry.provider,
            createdBy: entry.createdBy,
            createdAt: new Date(entry.createdAt),
            ...toRow(entry),
          });
        } else if (event.kind !== "default_changed") {
          await tx
            .update(connections)
            .set(toRow(entry))
            .where(
              and(
                eq(connections.id, entry.id),
                eq(connections.teamId, entry.teamId),
              ),
            );
        }
        await tx.insert(connectionEvents).values({
          teamId: event.teamId,
          provider: event.provider,
          connectionId: event.connectionId,
          kind: event.kind,
          actorKind: event.actor.kind,
          actorId: event.actor.kind === "member" ? event.actor.userId : null,
          defaultId,
          revision: event.revision,
          reason: event.reason ?? null,
          happenedAt: new Date(event.at),
        });
      });
    },
  };
}
