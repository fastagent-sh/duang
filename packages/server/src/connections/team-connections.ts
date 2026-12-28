import type { MemberActor } from "../lib/actor";
import type { Connection, ConnectionChange, ConnectionSet } from "./connection";
import { ConnectionError } from "./error";
import { checkedConnectionName } from "./name";
import {
  ConnectionConflict,
  type ConnectionStore,
  type SecretDisposal,
} from "./store";

export interface ConnectionListing {
  readonly connection: Connection;
  readonly isDefault: boolean;
}

/** What a team member can do with the team's connections. Deleted connections are not shown. */
export interface TeamConnections {
  list(): Promise<readonly ConnectionListing[]>;
  rename(id: string, name: string): Promise<ConnectionListing>;
  makeDefault(id: string): Promise<ConnectionListing>;
  remove(id: string): Promise<void>;
}

// Two members changing the same provider's connections at once is rare; a few reloads settle it,
// and a persistent conflict is reported rather than retried forever.
const ATTEMPTS = 3;

export function teamConnections(
  store: ConnectionStore,
  credentials: SecretDisposal,
  member: MemberActor,
  now: () => number = Date.now,
): TeamConnections {
  async function change(
    id: string,
    apply: (connections: ConnectionSet) => ConnectionChange,
  ): Promise<ConnectionSet> {
    for (let attempt = 1; ; attempt++) {
      const provider = await store.providerOf(member.teamId, id);
      if (provider === undefined)
        throw new ConnectionError({ code: "not_found" });
      const current = await store.load(member.teamId, provider);
      const entry = current.entries.find((candidate) => candidate.id === id);
      if (entry === undefined || entry.state.kind === "deleted")
        throw new ConnectionError({ code: "not_found" });
      const result = apply(current);
      try {
        await store.save(result);
      } catch (error) {
        if (error instanceof ConnectionConflict && attempt < ATTEMPTS) continue;
        throw error;
      }
      return result.set;
    }
  }

  function listing(connections: ConnectionSet, id: string): ConnectionListing {
    const connection = connections.entries.find((entry) => entry.id === id);
    if (connection === undefined)
      throw new Error("A saved connection is missing");
    return { connection, isDefault: connections.defaultId === id };
  }

  return {
    async list() {
      const listed = (await store.list(member.teamId)).flatMap((connections) =>
        connections.entries
          .filter((connection) => connection.state.kind !== "deleted")
          .map((connection) => listing(connections, connection.id)),
      );
      return listed.sort(
        (a, b) =>
          a.connection.provider.localeCompare(b.connection.provider) ||
          a.connection.createdAt - b.connection.createdAt ||
          a.connection.id.localeCompare(b.connection.id),
      );
    },
    async rename(id, name) {
      return listing(
        await change(id, (connections) =>
          connections.rename(member, id, checkedConnectionName(name), now()),
        ),
        id,
      );
    },
    async makeDefault(id) {
      return listing(
        await change(id, (connections) =>
          connections.setDefault(member, id, now()),
        ),
        id,
      );
    },
    async remove(id) {
      const removed = await change(id, (connections) =>
        connections.remove(member, id, now()),
      );
      const entry = removed.entries.find((candidate) => candidate.id === id);
      if (entry === undefined) throw new Error("A saved connection is missing");
      // Only now: until the deletion is stored the connection can still be used and needs its secret.
      await credentials.remove(member.teamId, entry.authorization.secretRef);
    },
  };
}
