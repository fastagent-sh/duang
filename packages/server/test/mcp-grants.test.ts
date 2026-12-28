import { expect, test } from "vitest";
import {
  Authorization,
  REDIRECT,
  RESOURCE,
  registered,
  type Tokens,
} from "./support/authorization";
import { Harness as Server, useHarness } from "./support/harness";
import { addMember, json, memberIdOf, startTeam } from "./support/teams";

const harness = useHarness();

type Harness = ReturnType<typeof harness>;
type Person = Awaited<ReturnType<Harness["person"]>>;

/** An approval for a team, as a client is given it. */
async function approved(h: Harness, person: Person, teamId: string) {
  const authorization = new Authorization(h, await registered(h), person);
  const tokens = await json<Tokens>(
    await authorization.redeem(await authorization.approve(teamId)),
  );
  return { authorization, tokens, access: tokens.access_token };
}

const whoamiWith = (h: Harness, token: string) =>
  h.get("/v1/whoami", { authorization: `Bearer ${token}`, origin: null });

const refresh = (h: Harness, grant: Awaited<ReturnType<typeof approved>>) =>
  h.post("/api/auth/oauth2/token", undefined, {
    origin: null,
    contentType: "application/x-www-form-urlencoded",
    raw: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: grant.tokens.refresh_token ?? "",
      client_id: grant.authorization.client.clientId,
      resource: RESOURCE,
    }).toString(),
  });

type Grants = {
  grants: {
    id: string;
    client: { id: string; name: string };
    person: { id: string; name: string };
    approved_at: string;
  }[];
};

const grantsOf = async (h: Harness, teamId: string, person: Person) =>
  (
    await json<Grants>(
      await h.get(`/v1/teams/${teamId}/grants`, { cookie: person.cookie }),
    )
  ).grants;

test("a person who leaves the team, or is removed from it, takes with them what they approved for it, and nothing else", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const elsewhere = await startTeam(h, owner, "Elsewhere");
  const { person } = await addMember(h, teamId, owner);
  // The same person is in another team too, and approved a client for it.
  await h.post(
    `/v1/teams/${elsewhere}/invitations`,
    { email: person.email, role: "member" },
    { cookie: owner.cookie },
  );
  const invitations = await json<{ invitations: { id: string }[] }>(
    await h.get(`/v1/teams/${elsewhere}/invitations`, { cookie: owner.cookie }),
  );
  await h.post(
    `/v1/invitations/${invitations.invitations[0]?.id}/accept`,
    {},
    { cookie: person.cookie },
  );
  const here = await approved(h, person, teamId);
  const there = await approved(h, person, elsewhere);
  const bystander = await approved(h, owner, teamId);

  const removed = await h.delete(
    `/v1/teams/${teamId}/members/${await memberIdOf(h, teamId, owner, person)}`,
    { cookie: owner.cookie },
  );
  expect(removed.status).toBe(204);

  expect((await whoamiWith(h, here.access)).status).toBe(401);
  expect((await refresh(h, here)).status).toBe(400);
  expect((await whoamiWith(h, there.access)).status).toBe(200);
  expect((await whoamiWith(h, bystander.access)).status).toBe(200);
  const [kept] = await h.rows(
    `select count(*)::int as n from teams.oauth_consent where user_id = '${person.id}'`,
  );
  expect(kept?.n).toBe(1);
  const [event] = await h.rows(
    `select action, actor_id from teams.mcp_grant_events where team_id = '${teamId}' and user_id = '${person.id}' and action <> 'approved'`,
  );
  expect(event).toEqual({ action: "left", actor_id: null });

  // Coming back is not getting it back: the approval ended, and what was given under it with it.
  await h.post(
    `/v1/teams/${teamId}/invitations`,
    { email: person.email, role: "member" },
    { cookie: owner.cookie },
  );
  const back = await json<{ invitations: { id: string; status: string }[] }>(
    await h.get(`/v1/teams/${teamId}/invitations`, { cookie: owner.cookie }),
  );
  const pending = back.invitations.find((i) => i.status === "pending");
  await h.post(
    `/v1/invitations/${pending?.id}/accept`,
    {},
    { cookie: person.cookie },
  );
  expect((await whoamiWith(h, here.access)).status).toBe(401);
  expect((await refresh(h, here)).status).toBe(400);
});

test("what ended cannot be given again, by a request that was already under way: the database refuses it", async () => {
  const h = harness();
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const { person } = await addMember(h, teamId, owner);
  const grant = await approved(h, person, teamId);
  const [seen] = await grantsOf(h, teamId, owner);
  await h.delete(`/v1/teams/${teamId}/grants/${seen?.id}`, {
    cookie: owner.cookie,
  });

  const client = grant.authorization.client.clientId;
  const token = (name: string) =>
    `insert into teams.oauth_access_token (id, token, client_id, user_id, reference_id, scopes, created_at, expires_at)
     values ('${crypto.randomUUID()}', '${name}', '${client}', '${person.id}', '${teamId}', array['mcp'], now(), now() + interval '1 hour')`;
  await expect(h.rows(token("late-token"))).rejects.toThrow(/approval/);
  // Nor is an approval made for someone who is not in the team.
  const outsider = await h.person();
  await expect(
    h.rows(
      `insert into teams.oauth_consent (id, client_id, user_id, reference_id, scopes, created_at, updated_at)
       values ('${crypto.randomUUID()}', '${client}', '${outsider.id}', '${teamId}', array['mcp'], now(), now())`,
    ),
  ).rejects.toThrow(/member/);
});

test("a client that names itself by the URL of its metadata document is found from it, and approved and given tokens as one that registered", async () => {
  const CLIENT = "https://client.example/oauth/client.json";
  const fetched: string[] = [];
  const h = new Server(harness().databaseURL, {
    clientMetadataFetch: async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      fetched.push(url);
      if (url !== CLIENT) return new Response("not found", { status: 404 });
      return Response.json({
        client_id: CLIENT,
        client_name: "A client with a document",
        redirect_uris: [REDIRECT],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      });
    },
  });
  const metadata = await json<Record<string, unknown>>(
    await h.get("/.well-known/oauth-authorization-server/api/auth", {
      origin: null,
    }),
  );
  expect(metadata.client_id_metadata_document_supported).toBe(true);

  const person = await h.person();
  const teamId = await startTeam(h, person);
  const authorization = new Authorization(h, { clientId: CLIENT }, person);
  const tokens = await json<Tokens>(
    await authorization.redeem(await authorization.approve(teamId)),
  );
  expect(fetched).toContain(CLIENT);
  expect((await whoamiWith(h, tokens.access_token)).status).toBe(200);
});
