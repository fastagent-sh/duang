import { expect, test } from "vitest";
import { Answer, Device } from "./support/device";
import { useHarness } from "./support/harness";
import { json, startTeam } from "./support/teams";

const harness = useHarness();

type Harness = ReturnType<typeof harness>;

const whoami = (h: Harness, key: string) =>
  h.get("/v1/whoami", { authorization: `Bearer ${key}`, origin: null });

type Errored = { error: string; error_description?: string };

/** A device asks, and its person approves it for a team. */
async function approved(
  h: Harness,
  teamId: string,
  owner: { cookie: string; id: string; email: string },
  label?: string,
) {
  const device = new Device(h);
  const { user_code } = await device.started(label);
  const answer = new Answer(h, owner, user_code);
  expect((await answer.view()).status).toBe(200);
  expect((await answer.approve(teamId)).status).toBe(200);
  return { device, answer };
}

test("a person who leaves the team ends the keys their devices were given for it, and not others", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const otherTeam = await startTeam(h, owner, "Second");
  const { addMember } = await import("./support/teams");
  const { person } = await addMember(h, teamId, owner);
  await h.post(
    `/v1/teams/${otherTeam}/invitations`,
    { email: person.email, role: "member" },
    { cookie: owner.cookie },
  );

  const here = await (await approved(h, teamId, person)).device.key();
  const manual = await json<{ key: string }>(
    await h.post(
      `/v1/teams/${teamId}/keys`,
      { name: "ours" },
      { cookie: owner.cookie },
    ),
  );
  const ownersDevice = await (await approved(h, teamId, owner)).device.key();
  expect((await whoami(h, here.access_token)).status).toBe(200);

  // An approval not yet redeemed ends too.
  const pending = await approved(h, teamId, person);

  const { memberIdOf } = await import("./support/teams");
  const memberId = await memberIdOf(h, teamId, owner, person);
  const removed = await h.delete(`/v1/teams/${teamId}/members/${memberId}`, {
    cookie: owner.cookie,
  });
  expect(removed.status).toBe(204);

  expect((await whoami(h, here.access_token)).status).toBe(401);
  expect((await whoami(h, manual.key)).status).toBe(200);
  expect((await whoami(h, ownersDevice.access_token)).status).toBe(200);
  const unredeemed = await pending.device.redeem();
  expect((await json<Errored>(unredeemed)).error).toBe("access_denied");
  const { keys } = await json<{ keys: { id: string }[] }>(
    await h.get(`/v1/teams/${teamId}/keys`, { cookie: owner.cookie }),
  );
  expect(keys.map((key) => key.id)).not.toContain(here.key_id);
  // That it ended is recorded, with the key's name, after the key is gone.
  const events = await h.rows(
    `select action, key_name from teams.team_key_events where key_id = '${here.key_id}' order by id`,
  );
  expect(events.map((event) => event.action)).toEqual(["created", "revoked"]);
});

test("a person who is not in the team when the key is made is given none, however it came to be", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const { addMember, memberIdOf } = await import("./support/teams");
  const { person } = await addMember(h, teamId, owner);
  const { device } = await approved(h, teamId, person);
  // Removed after the approval and before the device comes for its key, in a way the removal's own
  // cleanup did not see: the approval stands as written, and making the key is refused.
  const memberId = await memberIdOf(h, teamId, owner, person);
  await h.rows(
    `alter table teams.member disable trigger end_devices_of_removed_member`,
  );
  try {
    await h.delete(`/v1/teams/${teamId}/members/${memberId}`, {
      cookie: owner.cookie,
    });
    const refused = await device.redeem();
    expect(refused.status).toBe(400);
    expect((await json<Errored>(refused)).error).toBe("access_denied");
    expect(
      await h.rows(
        `select 1 from teams.device_keys where user_id = '${person.id}'`,
      ),
    ).toHaveLength(0);
  } finally {
    await h.rows(
      `alter table teams.member enable trigger end_devices_of_removed_member`,
    );
  }
});
