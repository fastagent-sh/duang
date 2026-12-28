import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import type { Authorization } from "../../src/connections/connection";
import { reportedRemoval } from "../../src/connections/secret-disposal";
import { connectionStorage } from "../../src/connections/storage";
import type {
  ConnectionStore,
  SecretDisposal,
} from "../../src/connections/store";
import { teamConnections } from "../../src/connections/team-connections";
import { secretStorage } from "../../src/credentials/storage";
import type { MemberActor } from "../../src/lib/actor";
import { report } from "./database";
import type { Harness, Person } from "./harness";

/** Runs against the harness's database as the server's own code would, with its own connection. */
export async function withStore<T>(
  h: Harness,
  run: (
    store: ConnectionStore,
    secrets: ReturnType<typeof secretStorage>,
  ) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString: h.databaseURL });
  await client.connect();
  try {
    const db = drizzle({ client });
    return await run(connectionStorage(db), secretStorage(db));
  } finally {
    await client.end();
  }
}

/** Adds a connection as `by`, with a secret row standing in for the sealed credential. */
export async function addConnection(
  h: Harness,
  teamId: string,
  by: Person,
  given: {
    id: string;
    provider?: string;
    name?: string;
    authorization?: Partial<Authorization>;
  },
): Promise<string> {
  const provider = given.provider ?? "hunter";
  const secretRef = `sec_${given.id}`;
  await withStore(h, async (store, secrets) => {
    await secrets.put({
      ref: secretRef,
      teamId,
      provider,
      scope: "seeded",
      iv: new Uint8Array(12),
      ciphertext: new Uint8Array(16),
    });
    const current = await store.load(teamId, provider);
    const { id, name } = given;
    const change = current.add(
      { kind: "member", teamId, userId: by.id } as const,
      {
        id,
        name: name ?? id,
        authorization: {
          kind: "api_key",
          secretRef,
          ...given.authorization,
        } as Authorization,
      },
      Date.now(),
    );
    await store.save(change);
  });
  return secretRef;
}

/** The member's connections with the secrets removed from the same database, as the entries wire them. */
export function connectionsFor(
  store: ConnectionStore,
  secrets: ReturnType<typeof secretStorage>,
  member: MemberActor,
  disposal: SecretDisposal = reportedRemoval(
    (teamId, ref) => secrets.delete(teamId, ref),
    report,
  ),
) {
  return teamConnections(store, disposal, member);
}
