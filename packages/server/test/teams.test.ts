import { expect, test } from "vitest";
import type { MailMessage } from "../src/teams/mail";
import { Harness, useHarness } from "./support/harness";
import { addMember, json, memberIdOf, startTeam } from "./support/teams";

const harness = useHarness();

test("a team is rolled back when creating its owner fails", async () => {
  const h = harness();
  const owner = await h.person();
  const name = `atomic-${crypto.randomUUID()}`;
  await h.rows(`CREATE FUNCTION refuse_test_owner() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'owner creation failed'; END;
  $$`);
  await h.rows(`CREATE TRIGGER refuse_test_owner BEFORE INSERT ON teams.member
    FOR EACH ROW WHEN (NEW.user_id = '${owner.id}') EXECUTE FUNCTION refuse_test_owner()`);
  try {
    await expect(
      h.post("/v1/teams", { name }, { cookie: owner.cookie }),
    ).rejects.toThrow();
    expect(
      await h.rows(`SELECT id FROM teams.organization WHERE name = '${name}'`),
    ).toEqual([]);
  } finally {
    await h.rows("DROP TRIGGER refuse_test_owner ON teams.member");
    await h.rows("DROP FUNCTION refuse_test_owner()");
  }
});

async function roles(
  h: ReturnType<typeof harness>,
  teamId: string,
  cookie: string,
) {
  const { members } = await json<{
    members: { user: { id: string }; role: string }[];
  }>(await h.get(`/v1/teams/${teamId}/members`, { cookie }));
  return Object.fromEntries(members.map((m) => [m.user.id, m.role]));
}

test("a team member can see stored profile images alongside members without an image", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const { person, memberId } = await addMember(h, teamId, owner);
  const image = "https://lh3.googleusercontent.com/a/photo=s96-c";
  await h.rows(
    `UPDATE teams."user" SET image = '${image}' WHERE id = '${person.id}'`,
  );

  const path = `/v1/teams/${teamId}/members`;
  const listing = await h.get(path, { cookie: person.cookie });
  expect(listing.status).toBe(200);
  expect(await json(listing)).toMatchObject({
    members: expect.arrayContaining([
      expect.objectContaining({
        user: expect.objectContaining({ id: owner.id, image: null }),
      }),
      expect.objectContaining({
        user: expect.objectContaining({ id: person.id, image }),
      }),
    ]),
  });

  const changed = await h.patch(
    `${path}/${memberId}`,
    { role: "owner" },
    {
      cookie: owner.cookie,
    },
  );
  expect(changed.status).toBe(200);
  expect(await json(changed)).toMatchObject({ user: { id: person.id, image } });
});

test("removing a person revokes access to the removed team without signing them out of other teams", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const { person, memberId } = await addMember(h, teamId, owner);
  // The removed person owns another team, which they reach with the same session.
  const otherTeam = await startTeam(h, person, "Theirs");
  await h.rows(
    `UPDATE teams.session SET active_organization_id = '${teamId}' WHERE user_id = '${person.id}'`,
  );
  const removed = await h.delete(`/v1/teams/${teamId}/members/${memberId}`, {
    cookie: owner.cookie,
  });
  expect(removed.status).toBe(204);
  // Their session stays active for other teams, while active_organization_id for the removed team is cleared.
  const current = await json<{
    session: { activeOrganizationId: string | null };
  }>(await h.get("/api/auth/get-session", { cookie: person.cookie }));
  expect(current.session.activeOrganizationId).toBeNull();
  expect(
    (await h.get(`/v1/teams/${teamId}/members`, { cookie: person.cookie }))
      .status,
  ).toBe(404);
  expect(
    (await h.get(`/v1/teams/${otherTeam}/members`, { cookie: person.cookie }))
      .status,
  ).toBe(200);
  // Their membership of the first team is gone, and the owner is untouched.
  expect(await roles(h, teamId, owner.cookie)).toEqual({ [owner.id]: "owner" });
});

async function invite(
  h: ReturnType<typeof harness>,
  teamId: string,
  cookie: string,
  email: string,
  role = "member",
) {
  return h.post(`/v1/teams/${teamId}/invitations`, { email, role }, { cookie });
}

async function pending(
  h: ReturnType<typeof harness>,
  teamId: string,
  cookie: string,
) {
  const { invitations } = await json<{ invitations: { id: string }[] }>(
    await h.get(`/v1/teams/${teamId}/invitations`, { cookie }),
  );
  return invitations.map((invitation) => invitation.id);
}

test("an invitation ends with its inviter: removed or demoted, it can no longer be accepted", async () => {
  const h = harness();
  for (const way of ["removed", "demoted"] as const) {
    const owner = await h.person();
    const teamId = await startTeam(h, owner);
    const { person: second } = await addMember(h, teamId, owner, "owner");
    const invitee = await h.person();
    const { id } = await json<{ id: string }>(
      await invite(h, teamId, owner.cookie, invitee.email, "owner"),
    );
    const inviterMemberId = await memberIdOf(h, teamId, second, owner);
    const url = `/v1/teams/${teamId}/members/${inviterMemberId}`;
    const changed =
      way === "removed"
        ? await h.delete(url, { cookie: second.cookie })
        : await h.patch(url, { role: "member" }, { cookie: second.cookie });
    expect(changed.status).toBe(way === "removed" ? 204 : 200);
    expect(await pending(h, teamId, second.cookie)).toEqual([]);
    const accepted = await h.post(
      `/v1/invitations/${id}/accept`,
      {},
      { cookie: invitee.cookie },
    );
    expect(accepted.status).toBe(404);
    expect(await json(accepted)).toEqual({ error: "not_found" });
  }
});

test("invitation preview reveals only team name, role and expiry, never email or inviter", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner, "Preview Team");
  const invitee = await h.person();
  const { id } = await json<{ id: string }>(
    await invite(h, teamId, owner.cookie, invitee.email, "member"),
  );
  const preview = await h.get(`/v1/invitations/${id}/preview`);
  expect(preview.status).toBe(200);
  const body = await json<Record<string, unknown>>(preview);
  expect(Object.keys(body).sort()).toEqual(["expires_at", "role", "team"]);
  expect(body.team).toEqual({ name: "Preview Team" });
  expect(JSON.stringify(body)).not.toContain(invitee.email);
  expect(JSON.stringify(body)).not.toContain(owner.email);
});

test("invitations distinguish wrong recipient from unverified email and hide pending offers until verified", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const invitee = await h.person();
  const other = await h.person();
  const { id } = await json<{ id: string }>(
    await invite(h, teamId, owner.cookie, invitee.email, "member"),
  );

  // Wrong signed-in account receives not_recipient.
  const wrongUser = await h.get(`/v1/invitations/${id}`, {
    cookie: other.cookie,
  });
  expect(wrongUser.status).toBe(403);
  expect(await json(wrongUser)).toEqual({ error: "not_recipient" });

  // Unverified recipient sees no pending invitations and receives email_not_verified.
  await h.rows(
    `UPDATE teams."user" SET email_verified = false WHERE id = '${invitee.id}'`,
  );
  const hidden = await json<{ invitations: unknown[] }>(
    await h.get("/v1/invitations", { cookie: invitee.cookie }),
  );
  expect(hidden.invitations).toEqual([]);
  const unverified = await h.post(
    `/v1/invitations/${id}/accept`,
    {},
    { cookie: invitee.cookie },
  );
  expect(unverified.status).toBe(403);
  expect(await json(unverified)).toEqual({ error: "email_not_verified" });
});

test("rejecting an invitation removes it from pending lists and blocks acceptance", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner, "Declined Team");
  const invitee = await h.person();
  const { id } = await json<{ id: string }>(
    await invite(h, teamId, owner.cookie, invitee.email, "member"),
  );

  const listed = await json<{ invitations: { id: string }[] }>(
    await h.get("/v1/invitations", { cookie: invitee.cookie }),
  );
  expect(listed.invitations.map((one) => one.id)).toEqual([id]);

  const rejected = await h.post(
    `/v1/invitations/${id}/reject`,
    {},
    { cookie: invitee.cookie },
  );
  expect(rejected.status).toBe(204);

  const after = await json<{ invitations: { id: string }[] }>(
    await h.get("/v1/invitations", { cookie: invitee.cookie }),
  );
  expect(after.invitations).toEqual([]);
  expect((await h.get(`/v1/invitations/${id}/preview`)).status).toBe(404);
  expect(
    (
      await h.post(
        `/v1/invitations/${id}/accept`,
        {},
        { cookie: invitee.cookie },
      )
    ).status,
  ).toBe(404);
});

test("inviting reports mail_delivery status and resends with HTML email when mail is configured", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner, "Mail Team");
  const sent: MailMessage[] = [];
  const withMail = new Harness(h.databaseURL, {
    mail: {
      send: async (message) => {
        sent.push(message);
      },
    },
  });
  const withoutMail = new Harness(h.databaseURL, { password: true });

  const email1 = `sent-${crypto.randomUUID()}@example.test`;
  const created = await json<{
    id: string;
    mail_delivery: string;
    inviter: { id: string; email: string };
  }>(
    await withMail.post(
      `/v1/teams/${teamId}/invitations`,
      { email: email1, role: "member" },
      { cookie: owner.cookie },
    ),
  );
  expect(created.mail_delivery).toBe("sent");
  expect(created.inviter.id).toBe(owner.id);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.html).toContain("Accept invitation");

  const resent = await withMail.post(
    `/v1/teams/${teamId}/invitations`,
    { email: email1, role: "member", resend: true },
    { cookie: owner.cookie },
  );
  expect(resent.status).toBe(200);
  expect(sent).toHaveLength(2);

  const email2 = `disabled-${crypto.randomUUID()}@example.test`;
  const disabled = await json<{ mail_delivery: string }>(
    await withoutMail.post(
      `/v1/teams/${teamId}/invitations`,
      { email: email2, role: "member" },
      { cookie: owner.cookie },
    ),
  );
  expect(disabled.mail_delivery).toBe("disabled");
});
