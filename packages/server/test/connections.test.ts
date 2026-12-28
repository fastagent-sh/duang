import { expect, test } from "vitest";
import { ConnectionConflict } from "../src/connections/store";
import {
  addConnection,
  connectionsFor,
  withStore,
} from "./support/connections";
import { type Harness, useHarness } from "./support/harness";
import { json, startTeam } from "./support/teams";

const harness = useHarness();

test("the record of who changed connections cannot be edited", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  await addConnection(h, teamId, owner, { id: "c-aud", provider: "p-aud" });
  for (const statement of [
    "UPDATE teams.connection_events SET actor_id = 'someone-else'",
    "DELETE FROM teams.connection_events",
    "TRUNCATE teams.connection_events",
  ])
    await expect(h.rows(statement)).rejects.toThrow("append-only");
});

test("a change made from an outdated revision is refused, and only one of two first connections is stored", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const member = { kind: "member", teamId, userId: owner.id } as const;
  const empty = await withStore(h, (store) => store.load(teamId, "p-race"));
  await withStore(h, async (_, secrets) => {
    for (const id of ["r1", "r2"])
      await secrets.put({
        ref: `sec_${id}`,
        teamId,
        provider: "p-race",
        scope: "seeded",
        iv: new Uint8Array(12),
        ciphertext: new Uint8Array(16),
      });
  });
  const add = (id: string) =>
    empty.add(
      member,
      {
        id,
        name: id,
        authorization: { kind: "api_key", secretRef: `sec_${id}` },
      },
      Date.now(),
    );
  // Each save has a connection of its own, as two requests would.
  const results = await Promise.allSettled(
    ["r1", "r2"].map((id) => withStore(h, (store) => store.save(add(id)))),
  );
  expect(results.map((result) => result.status).sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
  const rejected = results.find((result) => result.status === "rejected");
  expect(rejected?.reason).toBeInstanceOf(ConnectionConflict);
  const stored = await withStore(h, (store) => store.load(teamId, "p-race"));
  expect(stored.entries).toHaveLength(1);
  expect(stored.revision).toBe(1);
  // Both started from revision 0, so a later save from there is stale too.
  await expect(
    withStore(h, (store) => store.save(add("r2"))),
  ).rejects.toBeInstanceOf(ConnectionConflict);
});

test("a secret is removed only after the deletion is stored, and the store itself leaves it alone", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const secretRef = await addConnection(h, teamId, owner, {
    id: "c-order",
    provider: "p-order",
  });
  const member = { kind: "member", teamId, userId: owner.id } as const;
  await withStore(h, async (store, secrets) => {
    const seen: { stored: string | undefined; ref: string }[] = [];
    await connectionsFor(store, secrets, member, {
      async remove(_team, ref) {
        const [set] = await store.list(teamId);
        seen.push({
          stored: set?.entries.find((entry) => entry.id === "c-order")?.state
            .kind,
          ref,
        });
      },
    }).remove("c-order");
    expect(seen).toEqual([{ stored: "deleted", ref: secretRef }]);
    // Nothing above removed it: the store does not know where secrets live.
    expect(await secrets.get(teamId, secretRef)).toBeDefined();
  });
});

const KEY = "serper-key-0123456789";

type Opened = { url: string; provider: string; expires_at: string };

const tokenOf = (url: string) => url.slice(url.lastIndexOf("/") + 1);

async function open(h: Harness, teamId: string, cookie: string) {
  return h.post(
    `/v1/teams/${teamId}/connection-links`,
    { provider: "serper" },
    { cookie },
  );
}

async function openToken(h: Harness, teamId: string, cookie: string) {
  const response = await open(h, teamId, cookie);
  return tokenOf((await json<Opened>(response)).url);
}

async function paste(
  h: Harness,
  token: string,
  cookie: string,
  body: unknown = { secret: { key: KEY } },
) {
  return h.post(`/v1/connection-links/${token}/api-key`, body, { cookie });
}

async function count(h: Harness, sql: string): Promise<number> {
  return Number((await h.rows(sql))[0]?.n);
}

test("many callers at once get the one pending link", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const responses = await Promise.all(
    Array.from({ length: 6 }, () => open(h, teamId, owner.cookie)),
  );
  const urls = await Promise.all(
    responses.map(async (response) => (await json<Opened>(response)).url),
  );
  expect(new Set(urls).size).toBe(1);
  expect(
    await count(
      h,
      `SELECT count(*) AS n FROM teams.connection_links WHERE team_id = '${teamId}'`,
    ),
  ).toBe(1);
});

test("a link submitted twice at once makes one connection and leaves one secret", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const token = await openToken(h, teamId, owner.cookie);
  const responses = await Promise.all([
    paste(h, token, owner.cookie, { secret: { key: "first-key-0123456789" } }),
    paste(h, token, owner.cookie, { secret: { key: "second-key-0123456789" } }),
  ]);
  expect(responses.map((response) => response.status).sort()).toEqual([
    201, 410,
  ]);
  expect(
    await count(
      h,
      `SELECT count(*) AS n FROM teams.connections WHERE team_id = '${teamId}'`,
    ),
  ).toBe(1);
  // The submission that lost took its secret back.
  expect(
    await count(
      h,
      `SELECT count(*) AS n FROM teams.secrets WHERE team_id = '${teamId}'`,
    ),
  ).toBe(1);
});
