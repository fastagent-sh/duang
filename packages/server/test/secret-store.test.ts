import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { redactSecret } from "../src/credentials/inject";
import { secretStorage } from "../src/credentials/storage";
import { createTestDatabase, type TestDatabase } from "./support/database";
import { base64Key, request, vaultWith } from "./support/vault";

let database: TestDatabase;
let client: Client;

beforeAll(async () => {
  database = await createTestDatabase();
  client = new Client({ connectionString: database.url });
  await client.connect();
  for (const id of ["team-a", "team-b"])
    await client.query(
      `INSERT INTO teams.organization (id, name, slug, created_at) VALUES ('${id}', '${id}', '${id}', now())`,
    );
});
afterAll(async () => {
  await client?.end();
  await database?.drop();
});

const upstream = async () => Response.json({ ok: true });

test("secrets stored together by a new team share the one data key that was kept", async () => {
  // One connection each, so the first key really is written by all of them at once.
  const clients = await Promise.all(
    Array.from({ length: 5 }, async () => {
      const own = new Client({ connectionString: database.url });
      await own.connect();
      return own;
    }),
  );
  try {
    const stored = await Promise.all(
      clients.map(async (own) =>
        (
          await vaultWith(
            secretStorage(drizzle({ client: own })),
            upstream,
            `k1:${base64Key(1)}`,
          )
        ).store({
          teamId: "team-a",
          provider: "hunter",
          secret: redactSecret({ key: "a-key" }),
        }),
      ),
    );
    const keys = await client.query(
      "SELECT count(*)::int AS n FROM teams.team_data_keys WHERE team_id = 'team-a'",
    );
    expect(keys.rows[0].n).toBe(1);
    const vault = await vaultWith(
      secretStorage(drizzle({ client })),
      upstream,
      `k1:${base64Key(1)}`,
    );
    for (const result of stored) {
      if (result.kind !== "stored") throw new Error("Not stored");
      expect(
        await vault.send({
          teamId: "team-a",
          secretRef: result.secretRef,
          request: request("https://api.hunter.io/v2/email-finder"),
        }),
      ).toMatchObject({ kind: "response" });
    }
  } finally {
    await Promise.all(clients.map((own) => own.end()));
  }
});

test("a team's secrets and data key go with the team, and no one else's do", async () => {
  const vault = await vaultWith(
    secretStorage(drizzle({ client })),
    upstream,
    `k1:${base64Key(1)}`,
  );
  const [a, b] = await Promise.all(
    ["team-a", "team-b"].map((teamId) =>
      vault.store({
        teamId,
        provider: "hunter",
        secret: redactSecret({ key: teamId }),
      }),
    ),
  );
  if (a?.kind !== "stored" || b?.kind !== "stored")
    throw new Error("Not stored");
  await client.query("DELETE FROM teams.organization WHERE id = 'team-a'");
  const left = await client.query(
    "SELECT team_id FROM teams.secrets UNION ALL SELECT team_id FROM teams.team_data_keys",
  );
  expect(new Set(left.rows.map((row) => row.team_id))).toEqual(
    new Set(["team-b"]),
  );
  expect(
    await vault.send({
      teamId: "team-b",
      secretRef: b.secretRef,
      request: request("https://api.hunter.io/v2/email-finder"),
    }),
  ).toMatchObject({ kind: "response" });
});

test("a secret being renewed is held: a second renewal waits, and finds what the first wrote", async () => {
  await client.query(
    "INSERT INTO teams.organization (id, name, slug, created_at) VALUES ('team-r', 'team-r', 'team-r', now()) ON CONFLICT DO NOTHING",
  );
  const own = new Client({ connectionString: database.url });
  await own.connect();
  try {
    const first = secretStorage(drizzle({ client }));
    const second = secretStorage(drizzle({ client: own }));
    await first.put({
      ref: "sec_renewed",
      teamId: "team-r",
      provider: "sheets",
      scope: "deployment",
      iv: new Uint8Array(12),
      ciphertext: new Uint8Array([1]),
      accessExpiresAt: 1_000,
    });
    const seen: number[][] = [];
    let release: () => void = () => {};
    const holding = new Promise<void>((resolve) => {
      release = resolve;
    });
    const renewing = first.renew(
      "team-r",
      "sec_renewed",
      async (held, write) => {
        seen.push([...(held?.ciphertext ?? [])]);
        await holding;
        await write({
          iv: new Uint8Array(12),
          ciphertext: new Uint8Array([2]),
          accessExpiresAt: 2_000,
        });
      },
    );
    // The first has to hold it before the second asks, or the second may be the one that holds it.
    await vi.waitFor(() => expect(seen).toEqual([[1]]));
    // Asked while the first holds it, and only answered once the first is done.
    const waiting = second.renew("team-r", "sec_renewed", async (held) => {
      seen.push([...(held?.ciphertext ?? [])]);
      return held?.accessExpiresAt;
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(seen).toEqual([[1]]);
    release();
    await renewing;
    expect(await waiting).toBe(2_000);
    expect(seen).toEqual([[1], [2]]);
    // Another team's reference is the same as none, held or not.
    expect(
      await second.renew("team-a", "sec_renewed", async (held) => held),
    ).toBeUndefined();
  } finally {
    await own.end();
  }
});
