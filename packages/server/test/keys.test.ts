import { expect, test } from "vitest";
import { useHarness } from "./support/harness";
import { json, makeKey, startTeam } from "./support/teams";

const harness = useHarness();

async function events(h: ReturnType<typeof harness>, teamId: string) {
  return h.rows(
    `SELECT action, actor_id, key_id, key_name, team_id FROM teams.team_key_events WHERE team_id = '${teamId}' ORDER BY id`,
  );
}

test("the record cannot be changed, deleted or emptied, by anyone who can write to the table", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  await makeKey(h, teamId, owner);
  for (const statement of [
    `UPDATE teams.team_key_events SET actor_id = 'someone-else' WHERE team_id = '${teamId}'`,
    `DELETE FROM teams.team_key_events WHERE team_id = '${teamId}'`,
    "TRUNCATE teams.team_key_events",
  ])
    await expect(h.rows(statement)).rejects.toMatchObject({ code: "23001" });
  expect(await events(h, teamId)).toHaveLength(1);
});

// The next two break one write on purpose, by naming the key that its record refuses.
test("a key and its record are one change: when the record cannot be written, no key is made", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  await h.rows(
    "ALTER TABLE teams.team_key_events ADD CONSTRAINT refuse_creation CHECK (NOT (action = 'created' AND key_name = 'refused'))",
  );
  await expect(
    h.post(
      `/v1/teams/${teamId}/keys`,
      { name: "refused" },
      { cookie: owner.cookie },
    ),
  ).rejects.toThrow();
  const left = await h.rows(
    `SELECT count(*)::int AS n FROM teams.apikey WHERE reference_id = '${teamId}'`,
  );
  expect(left[0]?.n).toBe(0);
});

test("a revocation and its record are one change: when the record cannot be written, the key stays", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const { id, key } = await makeKey(h, teamId, owner, "unrevokable");
  await h.rows(
    "ALTER TABLE teams.team_key_events ADD CONSTRAINT refuse_revocation CHECK (NOT (action = 'revoked' AND key_name = 'unrevokable'))",
  );
  await expect(
    h.delete(`/v1/teams/${teamId}/keys/${id}`, { cookie: owner.cookie }),
  ).rejects.toThrow();
  const still = await h.get("/v1/whoami", { authorization: `Bearer ${key}` });
  expect(still.status).toBe(200);
  expect(await json(still)).toMatchObject({ team_id: teamId, key_id: id });
});

// A person acting for a team through a key asks which team it is: each key is told its own, and
// never another's.
test("a key is told the name of its own team by discover and whoami, and no other", async () => {
  const h = harness();
  const owner = await h.person();
  const first = await startTeam(h, owner, "Acme");
  const second = await startTeam(h, owner, "Globex");
  const a = await makeKey(h, first, owner, "a");
  const b = await makeKey(h, second, owner, "b");
  const told = async (key: string) =>
    (
      await json<{ team?: { id: string; name: string } }>(
        await h.get("/v1/discover", { authorization: `Bearer ${key}` }),
      )
    ).team;
  expect(await told(a.key)).toEqual({ id: first, name: "Acme" });
  expect(await told(b.key)).toEqual({ id: second, name: "Globex" });
  expect(
    await json(await h.get("/v1/whoami", { authorization: `Bearer ${a.key}` })),
  ).toEqual({ team_id: first, team_name: "Acme", key_id: a.id });
  expect(
    await json(await h.get("/v1/whoami", { authorization: `Bearer ${b.key}` })),
  ).toEqual({ team_id: second, team_name: "Globex", key_id: b.id });
});
