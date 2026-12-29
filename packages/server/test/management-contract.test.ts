import management from "@duang-ai/api/management-openapi";
import { expect, test } from "vitest";
import { MailDeliveryError } from "../src/teams/mail";
import { Authorization, registered } from "./support/authorization";
import { Harness, useHarness } from "./support/harness";
import {
  type ManagementSchema,
  validateManagement,
} from "./support/management-schema";
import { APPS, authorizationServer, sheets } from "./support/oauth";
import { search } from "./support/serper";
import { addMember, json, makeKey, startTeam } from "./support/teams";

const harness = useHarness();

// The console is written from the management contract, so what the server answers must be what
// the contract says. Each answer the contract documents is asked for here, and checked against
// the schema the contract gives it.

const ATTACKER = "https://attacker.example";
const LARGE = { name: "x", padding: "x".repeat(20000) };

type Given = {
  h: ReturnType<typeof harness>;
  cookie: string;
  teamId: string;
  keyId: string;
  /** Opens a link, and gives its token. */
  link(): Promise<string>;
  /** Makes a connection by way of a link, and gives its id. */
  connection(): Promise<string>;
  /** Adds a member to the team, and gives their membership's id and their cookie. */
  member(): Promise<{ id: string; cookie: string }>;
  /** Invites someone, and gives the invitation's id and the invited person's email and cookie. */
  invitation(): Promise<{ id: string; email: string; cookie: string }>;
  /** Makes a call with a key of the team, one that fails, and gives its id. */
  call(): Promise<string>;
  /** Has the owner approve an MCP client for the team, and gives the approval's id. */
  grant(): Promise<string>;
};

type Ask = (given: Given) => Promise<Response>;

const TEAMS = "/v1/teams";
const KEYS = "/v1/teams/{team_id}/keys";
const KEY = "/v1/teams/{team_id}/keys/{key_id}";
const GRANTS = "/v1/teams/{team_id}/grants";
const GRANT = "/v1/teams/{team_id}/grants/{grant_id}";
const ACTIVITY = "/v1/teams/{team_id}/activity";
const CALLS = "/v1/teams/{team_id}/calls";
const CALL = "/v1/teams/{team_id}/calls/{call_id}";
const PROVIDERS = "/v1/teams/{team_id}/connectable-providers";
const TEAM_PROVIDERS = "/v1/teams/{team_id}/providers";
const TEAM_PROVIDER = "/v1/teams/{team_id}/providers/{name}";
const teamProvider = (teamId: string, name = "serper") =>
  TEAM_PROVIDER.replace("{team_id}", teamId).replace("{name}", name);
const OPERATION = "/v1/teams/{team_id}/providers/{name}/operations/{operation}";
const operation = (teamId: string, name = "search") =>
  OPERATION.replace("{team_id}", teamId)
    .replace("{name}", "serper")
    .replace("{operation}", name);
const CAPABILITIES = "/v1/teams/{team_id}/capabilities";
const CAPABILITY = "/v1/teams/{team_id}/capabilities/{capability}";
const capability = (teamId: string, name = "google.serp.organic") =>
  CAPABILITY.replace("{team_id}", teamId).replace("{capability}", name);
const CONNECTIONS = "/v1/teams/{team_id}/connections";
const CONNECTION = "/v1/teams/{team_id}/connections/{connection_id}";
const LINKS = "/v1/teams/{team_id}/connection-links";
const LINK = "/v1/connection-links/{token}";
const PASTE = "/v1/connection-links/{token}/api-key";
const APPROVAL = "/v1/connection-links/{token}/approval";
const APPROVALS = "/v1/connection-approvals";
const OAUTH_APP = "/v1/teams/{team_id}/oauth-apps/{app}";
const oauthAppUrl = (teamId: string, app = "sheets") =>
  OAUTH_APP.replace("{team_id}", teamId).replace("{app}", app);
const MEMBERS = "/v1/teams/{team_id}/members";
const MEMBER = "/v1/teams/{team_id}/members/{member_id}";
const INVITES = "/v1/teams/{team_id}/invitations";
const INVITE = "/v1/teams/{team_id}/invitations/{invitation_id}";
const USER_INVITES = "/v1/invitations";
const PREVIEW = "/v1/invitations/{invitation_id}/preview";
const OFFER = "/v1/invitations/{invitation_id}";
const ACCEPT = "/v1/invitations/{invitation_id}/accept";
const REJECT = "/v1/invitations/{invitation_id}/reject";
const OWN = TEAM_PROVIDERS;
const OWN_ONE = TEAM_PROVIDER;
const OPERATIONS = "/v1/teams/{team_id}/providers/{name}/operations";
const SECRET = { secret: { key: "serper-key-0123456789" } };
const ACME = {
  name: "acme-api",
  base_url: "https://api.acme.example/v1",
  inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
};
/** A document with one operation, for the team's own provider. */
const DOCUMENT = {
  openapi: {
    openapi: "3.1.0",
    info: { title: "Acme", version: "1" },
    paths: { "/orders": { get: { operationId: "listOrders" } } },
  },
};
/** The same server on a deployment that has the app of a provider connected with OAuth. */
function withOAuth(h: Harness) {
  const upstream = authorizationServer({
    claims: { sub: "u", email: "a@b.test" },
  });
  return new Harness(h.databaseURL, {
    catalog: { providers: [sheets()], capabilities: [] },
    oauthApps: APPS,
    fetch: upstream.fetch,
  });
}
function withTeamOAuth(h: Harness) {
  return new Harness(h.databaseURL, {
    catalog: {
      providers: [sheets({ clientOwnership: "team" })],
      capabilities: [],
    },
  });
}
/** A link to the OAuth provider, and the state of an approval started from it. */
async function approvalOf(h: Harness, cookie: string, teamId: string) {
  const opened = await h.post(
    `/v1/teams/${teamId}/connection-links`,
    { provider: "sheets" },
    { cookie },
  );
  const { url } = await json<{ url: string }>(opened);
  const token = url.slice(url.lastIndexOf("/") + 1);
  const started = await h.post(
    `/v1/connection-links/${token}/approval`,
    undefined,
    {
      cookie,
    },
  );
  const sent = new URL((await json<{ url: string }>(started)).url);
  return { token, state: sent.searchParams.get("state") ?? "" };
}
/** Registers the team's own provider, and gives its path. */
async function registerAcme(h: Harness, cookie: string, teamId: string) {
  const made = await h.post(at(OWN, teamId, ""), ACME, { cookie });
  expect(made.status).toBe(201);
  return at(OWN_ONE, teamId, "").replace("{name}", ACME.name);
}
const at = (
  path: string,
  teamId: string,
  keyId: string,
  more: {
    connection?: string;
    token?: string;
    member?: string;
    invitation?: string;
    call?: string;
    grant?: string;
  } = {},
) =>
  path
    .replace("{team_id}", teamId)
    .replace("{key_id}", keyId)
    .replace("{call_id}", more.call ?? "call_none")
    .replace("{grant_id}", more.grant ?? "no-such-grant")
    .replace("{connection_id}", more.connection ?? "no-such-connection")
    .replace("{token}", more.token ?? "x".repeat(43))
    .replace("{member_id}", more.member ?? "no-such-member")
    .replace("{invitation_id}", more.invitation ?? "no-such-invitation");

const asks: Record<string, Ask> = {
  [`GET ${TEAMS} 200`]: ({ h, cookie }) => h.get(TEAMS, { cookie }),
  [`GET ${TEAMS} 401`]: ({ h }) => h.get(TEAMS),
  [`POST ${TEAMS} 201`]: ({ h, cookie }) =>
    h.post(TEAMS, { name: "Acme" }, { cookie }),
  [`POST ${TEAMS} 400`]: ({ h, cookie }) =>
    h.post(TEAMS, { name: " " }, { cookie }),
  [`POST ${TEAMS} 401`]: ({ h }) => h.post(TEAMS, { name: "Acme" }),
  [`POST ${TEAMS} 403`]: ({ h, cookie }) =>
    h.post(TEAMS, { name: "Acme" }, { cookie, origin: ATTACKER }),
  [`POST ${TEAMS} 413`]: ({ h, cookie }) => h.post(TEAMS, LARGE, { cookie }),

  [`GET ${KEYS} 200`]: ({ h, cookie, teamId, keyId }) =>
    h.get(at(KEYS, teamId, keyId), { cookie }),
  [`GET ${KEYS} 401`]: ({ h, teamId, keyId }) => h.get(at(KEYS, teamId, keyId)),
  [`GET ${KEYS} 404`]: async ({ h, teamId, keyId }) =>
    h.get(at(KEYS, teamId, keyId), { cookie: (await h.person()).cookie }),
  [`POST ${KEYS} 201`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(KEYS, teamId, keyId), { name: "agent" }, { cookie }),
  [`POST ${KEYS} 400`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(KEYS, teamId, keyId), { name: "" }, { cookie }),
  [`POST ${KEYS} 401`]: ({ h, teamId, keyId }) =>
    h.post(at(KEYS, teamId, keyId), { name: "agent" }),
  [`POST ${KEYS} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.post(
      at(KEYS, teamId, keyId),
      { name: "agent" },
      { cookie, origin: ATTACKER },
    ),
  [`POST ${KEYS} 404`]: async ({ h, teamId, keyId }) =>
    h.post(
      at(KEYS, teamId, keyId),
      { name: "agent" },
      { cookie: (await h.person()).cookie },
    ),
  [`POST ${KEYS} 413`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(KEYS, teamId, keyId), LARGE, { cookie }),

  [`PATCH ${KEY} 200`]: ({ h, cookie, teamId, keyId }) =>
    h.patch(at(KEY, teamId, keyId), { name: "renamed" }, { cookie }),
  [`PATCH ${KEY} 400`]: ({ h, cookie, teamId, keyId }) =>
    h.patch(at(KEY, teamId, keyId), { name: "" }, { cookie }),
  [`PATCH ${KEY} 401`]: ({ h, teamId, keyId }) =>
    h.patch(at(KEY, teamId, keyId), { name: "renamed" }),
  [`PATCH ${KEY} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.patch(
      at(KEY, teamId, keyId),
      { name: "renamed" },
      { cookie, origin: ATTACKER },
    ),
  [`PATCH ${KEY} 404`]: ({ h, cookie, teamId }) =>
    h.patch(at(KEY, teamId, "no-such-key"), { name: "renamed" }, { cookie }),
  [`PATCH ${KEY} 413`]: ({ h, cookie, teamId, keyId }) =>
    h.patch(at(KEY, teamId, keyId), LARGE, { cookie }),

  [`DELETE ${KEY} 204`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(KEY, teamId, keyId), { cookie }),
  [`DELETE ${KEY} 401`]: ({ h, teamId, keyId }) =>
    h.delete(at(KEY, teamId, keyId)),
  [`DELETE ${KEY} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(KEY, teamId, keyId), { cookie, origin: ATTACKER }),
  [`DELETE ${KEY} 404`]: ({ h, cookie, teamId }) =>
    h.delete(at(KEY, teamId, "no-such-key"), { cookie }),

  [`GET ${GRANTS} 200`]: async ({ h, cookie, teamId, keyId, grant }) => {
    await grant();
    return h.get(at(GRANTS, teamId, keyId), { cookie });
  },
  [`GET ${GRANTS} 401`]: ({ h, teamId, keyId }) =>
    h.get(at(GRANTS, teamId, keyId)),
  [`GET ${GRANTS} 404`]: async ({ h, teamId, keyId }) =>
    h.get(at(GRANTS, teamId, keyId), { cookie: (await h.person()).cookie }),

  [`DELETE ${GRANT} 204`]: async ({ h, cookie, teamId, keyId, grant }) =>
    h.delete(at(GRANT, teamId, keyId, { grant: await grant() }), { cookie }),
  [`DELETE ${GRANT} 401`]: ({ h, teamId, keyId }) =>
    h.delete(at(GRANT, teamId, keyId)),
  [`DELETE ${GRANT} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(GRANT, teamId, keyId), { cookie, origin: ATTACKER }),
  [`DELETE ${GRANT} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(GRANT, teamId, keyId), { cookie }),

  [`GET ${ACTIVITY} 200`]: ({ h, cookie, teamId, keyId }) =>
    h.get(at(ACTIVITY, teamId, keyId), { cookie }),
  [`GET ${ACTIVITY} 401`]: ({ h, teamId, keyId }) =>
    h.get(at(ACTIVITY, teamId, keyId)),
  [`GET ${ACTIVITY} 404`]: async ({ h, teamId, keyId }) =>
    h.get(at(ACTIVITY, teamId, keyId), { cookie: (await h.person()).cookie }),
  [`GET ${CALLS} 200`]: ({ h, cookie, teamId, keyId }) =>
    h.get(at(CALLS, teamId, keyId), { cookie }),
  [`GET ${CALLS} 400`]: ({ h, cookie, teamId, keyId }) =>
    h.get(`${at(CALLS, teamId, keyId)}?limit=0`, { cookie }),
  [`GET ${CALLS} 401`]: ({ h, teamId, keyId }) =>
    h.get(at(CALLS, teamId, keyId)),
  [`GET ${CALLS} 404`]: async ({ h, teamId, keyId }) =>
    h.get(at(CALLS, teamId, keyId), { cookie: (await h.person()).cookie }),

  [`GET ${CALL} 200`]: async ({ h, cookie, teamId, keyId, call }) =>
    h.get(at(CALL, teamId, keyId, { call: await call() }), { cookie }),
  [`GET ${CALL} 401`]: ({ h, teamId, keyId }) => h.get(at(CALL, teamId, keyId)),
  [`GET ${CALL} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.get(at(CALL, teamId, keyId), { cookie }),

  [`GET ${PROVIDERS} 200`]: ({ h, cookie, teamId, keyId }) =>
    h.get(at(PROVIDERS, teamId, keyId), { cookie }),
  [`GET ${PROVIDERS} 401`]: ({ h, teamId, keyId }) =>
    h.get(at(PROVIDERS, teamId, keyId)),
  [`GET ${PROVIDERS} 404`]: async ({ h, teamId, keyId }) =>
    h.get(at(PROVIDERS, teamId, keyId), { cookie: (await h.person()).cookie }),

  [`GET ${TEAM_PROVIDER} 200`]: ({ h, cookie, teamId }) =>
    h.get(teamProvider(teamId), { cookie }),
  [`GET ${TEAM_PROVIDER} 401`]: ({ h, teamId }) => h.get(teamProvider(teamId)),
  [`GET ${TEAM_PROVIDER} 404`]: ({ h, cookie, teamId }) =>
    h.get(teamProvider(teamId, "nobody"), { cookie }),

  [`GET ${OPERATION} 200`]: ({ h, cookie, teamId }) =>
    h.get(operation(teamId), { cookie }),
  [`GET ${OPERATION} 401`]: ({ h, teamId }) => h.get(operation(teamId)),
  [`GET ${OPERATION} 404`]: ({ h, cookie, teamId }) =>
    h.get(operation(teamId, "nothing"), { cookie }),

  [`GET ${CAPABILITIES} 200`]: ({ h, cookie, teamId, keyId }) =>
    h.get(at(CAPABILITIES, teamId, keyId), { cookie }),
  [`GET ${CAPABILITIES} 401`]: ({ h, teamId, keyId }) =>
    h.get(at(CAPABILITIES, teamId, keyId)),
  [`GET ${CAPABILITIES} 404`]: async ({ h, teamId, keyId }) =>
    h.get(at(CAPABILITIES, teamId, keyId), {
      cookie: (await h.person()).cookie,
    }),
  [`GET ${CAPABILITY} 200`]: ({ h, cookie, teamId }) =>
    h.get(capability(teamId), { cookie }),
  [`GET ${CAPABILITY} 401`]: ({ h, teamId }) => h.get(capability(teamId)),
  [`GET ${CAPABILITY} 404`]: ({ h, cookie, teamId }) =>
    h.get(capability(teamId, "nothing.at.all"), { cookie }),

  [`GET ${CONNECTIONS} 200`]: async ({
    h,
    cookie,
    teamId,
    keyId,
    connection,
  }) => {
    await connection();
    return h.get(at(CONNECTIONS, teamId, keyId), { cookie });
  },
  [`GET ${CONNECTIONS} 401`]: ({ h, teamId, keyId }) =>
    h.get(at(CONNECTIONS, teamId, keyId)),
  [`GET ${CONNECTIONS} 404`]: async ({ h, teamId, keyId }) =>
    h.get(at(CONNECTIONS, teamId, keyId), {
      cookie: (await h.person()).cookie,
    }),

  [`PATCH ${CONNECTION} 200`]: async ({
    h,
    cookie,
    teamId,
    keyId,
    connection,
  }) =>
    h.patch(
      at(CONNECTION, teamId, keyId, { connection: await connection() }),
      { name: "renamed" },
      { cookie },
    ),
  [`PATCH ${CONNECTION} 400`]: async ({
    h,
    cookie,
    teamId,
    keyId,
    connection,
  }) =>
    h.patch(
      at(CONNECTION, teamId, keyId, { connection: await connection() }),
      { name: "" },
      { cookie },
    ),
  [`PATCH ${CONNECTION} 401`]: ({ h, teamId, keyId }) =>
    h.patch(at(CONNECTION, teamId, keyId), { name: "renamed" }),
  [`PATCH ${CONNECTION} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.patch(
      at(CONNECTION, teamId, keyId),
      { name: "renamed" },
      { cookie, origin: ATTACKER },
    ),
  [`PATCH ${CONNECTION} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.patch(at(CONNECTION, teamId, keyId), { name: "renamed" }, { cookie }),
  [`PATCH ${CONNECTION} 413`]: ({ h, cookie, teamId, keyId }) =>
    h.patch(at(CONNECTION, teamId, keyId), LARGE, { cookie }),

  [`DELETE ${CONNECTION} 204`]: async ({
    h,
    cookie,
    teamId,
    keyId,
    connection,
  }) =>
    h.delete(
      at(CONNECTION, teamId, keyId, { connection: await connection() }),
      { cookie },
    ),
  [`DELETE ${CONNECTION} 401`]: ({ h, teamId, keyId }) =>
    h.delete(at(CONNECTION, teamId, keyId)),
  [`DELETE ${CONNECTION} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(CONNECTION, teamId, keyId), { cookie, origin: ATTACKER }),
  [`DELETE ${CONNECTION} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(CONNECTION, teamId, keyId), { cookie }),

  [`POST ${LINKS} 200`]: async ({ h, cookie, teamId, keyId, link }) => {
    await link();
    return h.post(at(LINKS, teamId, keyId), { provider: "serper" }, { cookie });
  },
  [`POST ${LINKS} 201`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(LINKS, teamId, keyId), { provider: "serper" }, { cookie }),
  [`POST ${LINKS} 400`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(LINKS, teamId, keyId), { provider: "nowhere" }, { cookie }),
  [`POST ${LINKS} 401`]: ({ h, teamId, keyId }) =>
    h.post(at(LINKS, teamId, keyId), { provider: "serper" }),
  [`POST ${LINKS} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.post(
      at(LINKS, teamId, keyId),
      { provider: "serper" },
      { cookie, origin: ATTACKER },
    ),
  [`POST ${LINKS} 404`]: async ({ h, teamId, keyId }) =>
    h.post(
      at(LINKS, teamId, keyId),
      { provider: "serper" },
      { cookie: (await h.person()).cookie },
    ),
  [`POST ${LINKS} 413`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(LINKS, teamId, keyId), LARGE, { cookie }),

  [`GET ${LINK} 200`]: async ({ h, cookie, teamId, keyId, link }) =>
    h.get(at(LINK, teamId, keyId, { token: await link() }), { cookie }),
  [`GET ${LINK} 401`]: async ({ h, teamId, keyId, link }) =>
    h.get(at(LINK, teamId, keyId, { token: await link() })),
  [`GET ${LINK} 404`]: async ({ h, teamId, keyId, link }) =>
    h.get(at(LINK, teamId, keyId, { token: await link() }), {
      cookie: (await h.person()).cookie,
    }),
  [`GET ${LINK} 410`]: async ({ h, cookie, teamId, keyId, link }) => {
    const token = await link();
    await h.post(at(PASTE, teamId, keyId, { token }), SECRET, { cookie });
    return h.get(at(LINK, teamId, keyId, { token }), { cookie });
  },

  [`POST ${PASTE} 201`]: async ({ h, cookie, teamId, keyId, link }) =>
    h.post(at(PASTE, teamId, keyId, { token: await link() }), SECRET, {
      cookie,
    }),
  [`POST ${PASTE} 400`]: async ({ h, cookie, teamId, keyId, link }) =>
    h.post(
      at(PASTE, teamId, keyId, { token: await link() }),
      { secret: {} },
      { cookie },
    ),
  [`POST ${PASTE} 401`]: async ({ h, teamId, keyId, link }) =>
    h.post(at(PASTE, teamId, keyId, { token: await link() }), SECRET),
  [`POST ${PASTE} 403`]: async ({ h, cookie, teamId, keyId, link }) =>
    h.post(at(PASTE, teamId, keyId, { token: await link() }), SECRET, {
      cookie,
      origin: ATTACKER,
    }),
  [`POST ${PASTE} 404`]: async ({ h, teamId, keyId, link }) =>
    h.post(at(PASTE, teamId, keyId, { token: await link() }), SECRET, {
      cookie: (await h.person()).cookie,
    }),
  [`POST ${PASTE} 410`]: async ({ h, cookie, teamId, keyId, link }) => {
    const token = await link();
    await h.post(at(PASTE, teamId, keyId, { token }), SECRET, { cookie });
    return h.post(at(PASTE, teamId, keyId, { token }), SECRET, { cookie });
  },
  [`POST ${APPROVAL} 201`]: async ({ h, cookie, teamId }) => {
    const o = withOAuth(h);
    const { token } = await approvalOf(o, cookie, teamId);
    return o.post(`/v1/connection-links/${token}/approval`, undefined, {
      cookie,
    });
  },
  [`POST ${APPROVAL} 400`]: async ({ h, cookie, teamId, keyId, link }) =>
    h.post(at(APPROVAL, teamId, keyId, { token: await link() }), undefined, {
      cookie,
    }),
  [`POST ${APPROVAL} 401`]: async ({ h, teamId, keyId, link }) =>
    h.post(at(APPROVAL, teamId, keyId, { token: await link() }), undefined),
  [`POST ${APPROVAL} 403`]: async ({ h, cookie, teamId, keyId, link }) =>
    h.post(at(APPROVAL, teamId, keyId, { token: await link() }), undefined, {
      cookie,
      origin: ATTACKER,
    }),
  [`POST ${APPROVAL} 404`]: async ({ h, teamId, keyId, link }) =>
    h.post(at(APPROVAL, teamId, keyId, { token: await link() }), undefined, {
      cookie: (await h.person()).cookie,
    }),
  [`POST ${APPROVAL} 410`]: async ({ h, cookie, teamId, keyId, link }) => {
    const token = await link();
    await h.post(at(PASTE, teamId, keyId, { token }), SECRET, { cookie });
    return h.post(at(APPROVAL, teamId, keyId, { token }), undefined, {
      cookie,
    });
  },
  [`POST ${APPROVALS} 200`]: async ({ h, cookie, teamId }) => {
    const o = withOAuth(h);
    const { state } = await approvalOf(o, cookie, teamId);
    return o.post(APPROVALS, { state, code: "good-code" }, { cookie });
  },
  [`POST ${APPROVALS} 400`]: ({ h, cookie }) =>
    h.post(APPROVALS, { state: "s", code: "c", error: "e" }, { cookie }),
  [`POST ${APPROVALS} 401`]: ({ h }) =>
    h.post(APPROVALS, { state: "s", code: "c" }),
  [`POST ${APPROVALS} 403`]: ({ h, cookie }) =>
    h.post(APPROVALS, { state: "s", code: "c" }, { cookie, origin: ATTACKER }),
  [`POST ${APPROVALS} 404`]: async ({ h, cookie, teamId, member }) => {
    const o = withOAuth(h);
    const { state } = await approvalOf(o, cookie, teamId);
    const other = await member();
    return o.post(
      APPROVALS,
      { state, code: "good-code" },
      { cookie: other.cookie },
    );
  },
  [`POST ${APPROVALS} 410`]: ({ h, cookie }) =>
    h.post(APPROVALS, { state: "never-started", code: "c" }, { cookie }),
  [`POST ${APPROVALS} 413`]: ({ h, cookie }) =>
    h.post(APPROVALS, LARGE, { cookie }),
  [`POST ${PASTE} 413`]: async ({ h, cookie, teamId, keyId, link }) =>
    h.post(at(PASTE, teamId, keyId, { token: await link() }), LARGE, {
      cookie,
    }),

  [`GET ${OAUTH_APP} 200`]: ({ h, cookie, teamId }) =>
    withTeamOAuth(h).get(oauthAppUrl(teamId), { cookie }),
  [`GET ${OAUTH_APP} 400`]: ({ h, cookie, teamId }) =>
    withTeamOAuth(h).get(oauthAppUrl(teamId, "unknown-app"), { cookie }),
  [`GET ${OAUTH_APP} 401`]: ({ h, teamId }) =>
    withTeamOAuth(h).get(oauthAppUrl(teamId)),
  [`GET ${OAUTH_APP} 404`]: async ({ h, teamId }) =>
    withTeamOAuth(h).get(oauthAppUrl(teamId), {
      cookie: (await h.person()).cookie,
    }),
  [`PUT ${OAUTH_APP} 200`]: ({ h, cookie, teamId }) =>
    withTeamOAuth(h).put(
      oauthAppUrl(teamId),
      { client_id: "cli_123", client_secret: "sec_123" },
      { cookie },
    ),
  [`PUT ${OAUTH_APP} 400`]: ({ h, cookie, teamId }) =>
    withTeamOAuth(h).put(
      oauthAppUrl(teamId),
      { client_id: "", client_secret: "sec_123" },
      { cookie },
    ),
  [`PUT ${OAUTH_APP} 401`]: ({ h, teamId }) =>
    withTeamOAuth(h).put(oauthAppUrl(teamId), {
      client_id: "cli_123",
      client_secret: "sec_123",
    }),
  [`PUT ${OAUTH_APP} 403`]: async ({ h, teamId, member }) =>
    withTeamOAuth(h).put(
      oauthAppUrl(teamId),
      { client_id: "cli_123", client_secret: "sec_123" },
      { cookie: (await member()).cookie },
    ),
  [`PUT ${OAUTH_APP} 404`]: async ({ h, teamId }) =>
    withTeamOAuth(h).put(
      oauthAppUrl(teamId),
      { client_id: "cli_123", client_secret: "sec_123" },
      { cookie: (await h.person()).cookie },
    ),
  [`PUT ${OAUTH_APP} 413`]: ({ h, cookie, teamId }) =>
    withTeamOAuth(h).put(oauthAppUrl(teamId), LARGE, { cookie }),
  [`DELETE ${OAUTH_APP} 204`]: ({ h, cookie, teamId }) =>
    withTeamOAuth(h).delete(oauthAppUrl(teamId), { cookie }),
  [`DELETE ${OAUTH_APP} 400`]: ({ h, cookie, teamId }) =>
    withTeamOAuth(h).delete(oauthAppUrl(teamId, "unknown-app"), { cookie }),
  [`DELETE ${OAUTH_APP} 401`]: ({ h, teamId }) =>
    withTeamOAuth(h).delete(oauthAppUrl(teamId)),
  [`DELETE ${OAUTH_APP} 403`]: async ({ h, teamId, member }) =>
    withTeamOAuth(h).delete(oauthAppUrl(teamId), {
      cookie: (await member()).cookie,
    }),
  [`DELETE ${OAUTH_APP} 404`]: async ({ h, teamId }) =>
    withTeamOAuth(h).delete(oauthAppUrl(teamId), {
      cookie: (await h.person()).cookie,
    }),

  [`GET ${MEMBERS} 200`]: ({ h, cookie, teamId, keyId }) =>
    h.get(at(MEMBERS, teamId, keyId), { cookie }),
  [`GET ${MEMBERS} 401`]: ({ h, teamId, keyId }) =>
    h.get(at(MEMBERS, teamId, keyId)),
  [`GET ${MEMBERS} 404`]: async ({ h, teamId, keyId }) =>
    h.get(at(MEMBERS, teamId, keyId), { cookie: (await h.person()).cookie }),

  [`PATCH ${MEMBER} 200`]: async ({ h, cookie, teamId, keyId, member }) =>
    h.patch(
      at(MEMBER, teamId, keyId, { member: (await member()).id }),
      { role: "owner" },
      { cookie },
    ),
  [`PATCH ${MEMBER} 400`]: async ({ h, cookie, teamId, keyId, member }) =>
    h.patch(
      at(MEMBER, teamId, keyId, { member: (await member()).id }),
      { role: "boss" },
      { cookie },
    ),
  [`PATCH ${MEMBER} 401`]: ({ h, teamId, keyId }) =>
    h.patch(at(MEMBER, teamId, keyId), { role: "owner" }),
  [`PATCH ${MEMBER} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.patch(
      at(MEMBER, teamId, keyId),
      { role: "owner" },
      { cookie, origin: ATTACKER },
    ),
  [`PATCH ${MEMBER} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.patch(at(MEMBER, teamId, keyId), { role: "owner" }, { cookie }),
  [`PATCH ${MEMBER} 409`]: async ({ h, cookie, teamId, keyId }) => {
    const { members } = await json<{
      members: { id: string; role: string }[];
    }>(await h.get(at(MEMBERS, teamId, keyId), { cookie }));
    const owner = members.find((one) => one.role === "owner");
    return h.patch(
      at(MEMBER, teamId, keyId, { member: owner?.id ?? "" }),
      { role: "member" },
      { cookie },
    );
  },
  [`PATCH ${MEMBER} 413`]: ({ h, cookie, teamId, keyId }) =>
    h.patch(at(MEMBER, teamId, keyId), LARGE, { cookie }),

  [`DELETE ${MEMBER} 204`]: async ({ h, cookie, teamId, keyId, member }) =>
    h.delete(at(MEMBER, teamId, keyId, { member: (await member()).id }), {
      cookie,
    }),
  [`DELETE ${MEMBER} 401`]: ({ h, teamId, keyId }) =>
    h.delete(at(MEMBER, teamId, keyId)),
  [`DELETE ${MEMBER} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(MEMBER, teamId, keyId), { cookie, origin: ATTACKER }),
  [`DELETE ${MEMBER} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(MEMBER, teamId, keyId), { cookie }),
  [`DELETE ${MEMBER} 409`]: async ({ h, cookie, teamId, keyId }) => {
    const { members } = await json<{
      members: { id: string; role: string }[];
    }>(await h.get(at(MEMBERS, teamId, keyId), { cookie }));
    const owner = members.find((one) => one.role === "owner");
    return h.delete(at(MEMBER, teamId, keyId, { member: owner?.id ?? "" }), {
      cookie,
    });
  },

  [`GET ${INVITES} 200`]: async ({ h, cookie, teamId, keyId, invitation }) => {
    await invitation();
    return h.get(at(INVITES, teamId, keyId), { cookie });
  },
  [`GET ${INVITES} 401`]: ({ h, teamId, keyId }) =>
    h.get(at(INVITES, teamId, keyId)),
  [`GET ${INVITES} 403`]: async ({ h, teamId, keyId, member }) =>
    h.get(at(INVITES, teamId, keyId), { cookie: (await member()).cookie }),
  [`GET ${INVITES} 404`]: async ({ h, teamId, keyId }) =>
    h.get(at(INVITES, teamId, keyId), { cookie: (await h.person()).cookie }),
  [`POST ${INVITES} 200`]: async ({ h, cookie, teamId, keyId, invitation }) => {
    const { email } = await invitation();
    return h.post(
      at(INVITES, teamId, keyId),
      { email, role: "member", resend: true },
      { cookie },
    );
  },
  [`POST ${INVITES} 201`]: async ({ h, cookie, teamId, keyId }) =>
    h.post(
      at(INVITES, teamId, keyId),
      { email: (await h.person()).email, role: "member" },
      { cookie },
    ),
  [`POST ${INVITES} 400`]: ({ h, cookie, teamId, keyId }) =>
    h.post(
      at(INVITES, teamId, keyId),
      { email: "not an email", role: "member" },
      { cookie },
    ),
  [`POST ${INVITES} 401`]: ({ h, teamId, keyId }) =>
    h.post(at(INVITES, teamId, keyId), { email: "a@b.test", role: "member" }),
  [`POST ${INVITES} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.post(
      at(INVITES, teamId, keyId),
      { email: "a@b.test", role: "member" },
      { cookie, origin: ATTACKER },
    ),
  [`POST ${INVITES} 404`]: async ({ h, teamId, keyId }) =>
    h.post(
      at(INVITES, teamId, keyId),
      { email: "a@b.test", role: "member" },
      { cookie: (await h.person()).cookie },
    ),
  [`POST ${INVITES} 409`]: async ({ h, cookie, teamId, keyId, invitation }) => {
    const { email } = await invitation();
    return h.post(
      at(INVITES, teamId, keyId),
      { email, role: "member" },
      { cookie },
    );
  },
  [`POST ${INVITES} 413`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(INVITES, teamId, keyId), LARGE, { cookie }),
  [`POST ${INVITES} 503`]: async ({ h, cookie, teamId, keyId }) => {
    const unavailable = new Harness(h.databaseURL, {
      mail: {
        send: async () => {
          throw new MailDeliveryError({ reason: "unavailable" });
        },
      },
    });
    return unavailable.post(
      at(INVITES, teamId, keyId),
      {
        email: `undelivered-${crypto.randomUUID()}@example.test`,
        role: "member",
      },
      { cookie },
    );
  },

  [`DELETE ${INVITE} 204`]: async ({ h, cookie, teamId, keyId, invitation }) =>
    h.delete(
      at(INVITE, teamId, keyId, { invitation: (await invitation()).id }),
      { cookie },
    ),
  [`DELETE ${INVITE} 401`]: ({ h, teamId, keyId }) =>
    h.delete(at(INVITE, teamId, keyId)),
  [`DELETE ${INVITE} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(INVITE, teamId, keyId), { cookie, origin: ATTACKER }),
  [`DELETE ${INVITE} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(INVITE, teamId, keyId), { cookie }),

  [`GET ${USER_INVITES} 200`]: async ({ h, invitation }) => {
    const { cookie } = await invitation();
    return h.get(USER_INVITES, { cookie });
  },
  [`GET ${USER_INVITES} 401`]: ({ h }) => h.get(USER_INVITES),

  [`GET ${PREVIEW} 200`]: async ({ h, teamId, keyId, invitation }) => {
    const { id } = await invitation();
    return h.get(at(PREVIEW, teamId, keyId, { invitation: id }));
  },
  [`GET ${PREVIEW} 404`]: ({ h, teamId, keyId }) =>
    h.get(at(PREVIEW, teamId, keyId)),
  [`GET ${PREVIEW} 429`]: async ({ h, teamId, keyId }) => {
    const address = "198.51.100.77";
    const path = at(PREVIEW, teamId, keyId);
    for (let i = 0; i < 30; i++) await h.get(path, { address });
    return h.get(path, { address });
  },

  [`GET ${OFFER} 200`]: async ({ h, teamId, keyId, invitation }) => {
    const { id, cookie } = await invitation();
    return h.get(at(OFFER, teamId, keyId, { invitation: id }), { cookie });
  },
  [`GET ${OFFER} 401`]: ({ h, teamId, keyId }) =>
    h.get(at(OFFER, teamId, keyId)),
  [`GET ${OFFER} 403`]: async ({ h, teamId, keyId, invitation }) =>
    h.get(at(OFFER, teamId, keyId, { invitation: (await invitation()).id }), {
      cookie: (await h.person()).cookie,
    }),
  [`GET ${OFFER} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.get(at(OFFER, teamId, keyId), { cookie }),

  [`POST ${ACCEPT} 200`]: async ({ h, teamId, keyId, invitation }) => {
    const { id, cookie } = await invitation();
    return h.post(
      at(ACCEPT, teamId, keyId, { invitation: id }),
      {},
      { cookie },
    );
  },
  [`POST ${ACCEPT} 401`]: ({ h, teamId, keyId }) =>
    h.post(at(ACCEPT, teamId, keyId), {}),
  [`POST ${ACCEPT} 403`]: async ({ h, teamId, keyId, invitation }) =>
    h.post(
      at(ACCEPT, teamId, keyId, { invitation: (await invitation()).id }),
      {},
      { cookie: (await h.person()).cookie },
    ),
  [`POST ${ACCEPT} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(ACCEPT, teamId, keyId), {}, { cookie }),

  [`POST ${REJECT} 204`]: async ({ h, teamId, keyId, invitation }) => {
    const { id, cookie } = await invitation();
    return h.post(
      at(REJECT, teamId, keyId, { invitation: id }),
      {},
      { cookie },
    );
  },
  [`POST ${REJECT} 401`]: ({ h, teamId, keyId }) =>
    h.post(at(REJECT, teamId, keyId), {}),
  [`POST ${REJECT} 403`]: async ({ h, teamId, keyId, invitation }) =>
    h.post(
      at(REJECT, teamId, keyId, { invitation: (await invitation()).id }),
      {},
      { cookie: (await h.person()).cookie },
    ),
  [`POST ${REJECT} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(REJECT, teamId, keyId), {}, { cookie }),

  [`GET ${OWN} 200`]: async ({ h, cookie, teamId, keyId }) => {
    await registerAcme(h, cookie, teamId);
    return h.get(at(OWN, teamId, keyId), { cookie });
  },
  [`GET ${OWN} 401`]: ({ h, teamId, keyId }) => h.get(at(OWN, teamId, keyId)),
  [`GET ${OWN} 404`]: async ({ h, teamId, keyId }) =>
    h.get(at(OWN, teamId, keyId), { cookie: (await h.person()).cookie }),
  [`POST ${OWN} 201`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(OWN, teamId, keyId), ACME, { cookie }),
  [`POST ${OWN} 400`]: ({ h, cookie, teamId, keyId }) =>
    h.post(
      at(OWN, teamId, keyId),
      { ...ACME, base_url: "http://api.acme.example" },
      { cookie },
    ),
  [`POST ${OWN} 401`]: ({ h, teamId, keyId }) =>
    h.post(at(OWN, teamId, keyId), ACME),
  [`POST ${OWN} 403`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(OWN, teamId, keyId), ACME, { cookie, origin: ATTACKER }),
  [`POST ${OWN} 404`]: async ({ h, teamId, keyId }) =>
    h.post(at(OWN, teamId, keyId), ACME, {
      cookie: (await h.person()).cookie,
    }),
  [`POST ${OWN} 409`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(OWN, teamId, keyId), { ...ACME, name: "serper" }, { cookie }),
  [`POST ${OWN} 413`]: ({ h, cookie, teamId, keyId }) =>
    h.post(at(OWN, teamId, keyId), LARGE, { cookie }),
  [`POST ${OWN} 422`]: ({ h, cookie, teamId, keyId }) =>
    new Harness(h.databaseURL, {
      probe: { reachable: async () => false },
    }).post(at(OWN, teamId, keyId), ACME, { cookie }),

  [`PUT ${OPERATIONS} 200`]: async ({ h, cookie, teamId }) =>
    h.put(`${await registerAcme(h, cookie, teamId)}/operations`, DOCUMENT, {
      cookie,
    }),
  [`PUT ${OPERATIONS} 400`]: async ({ h, cookie, teamId }) =>
    h.put(
      `${await registerAcme(h, cookie, teamId)}/operations`,
      { openapi: { swagger: "2.0" } },
      { cookie },
    ),
  [`PUT ${OPERATIONS} 401`]: async ({ h, cookie, teamId }) =>
    h.put(`${await registerAcme(h, cookie, teamId)}/operations`, DOCUMENT),
  [`PUT ${OPERATIONS} 403`]: async ({ h, cookie, teamId }) =>
    h.put(`${await registerAcme(h, cookie, teamId)}/operations`, DOCUMENT, {
      cookie,
      origin: ATTACKER,
    }),
  [`PUT ${OPERATIONS} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.put(
      at(OPERATIONS, teamId, keyId).replace("{name}", "nothing"),
      DOCUMENT,
      {
        cookie,
      },
    ),
  [`PUT ${OPERATIONS} 413`]: async ({ h, cookie, teamId }) =>
    h.put(
      `${await registerAcme(h, cookie, teamId)}/operations`,
      { openapi: { padding: "x".repeat(11 * 1024 * 1024) } },
      { cookie },
    ),
  [`DELETE ${OPERATIONS} 204`]: async ({ h, cookie, teamId }) => {
    const path = `${await registerAcme(h, cookie, teamId)}/operations`;
    await h.put(path, DOCUMENT, { cookie });
    return h.delete(path, { cookie });
  },
  [`DELETE ${OPERATIONS} 401`]: async ({ h, cookie, teamId }) =>
    h.delete(`${await registerAcme(h, cookie, teamId)}/operations`),
  [`DELETE ${OPERATIONS} 403`]: async ({ h, cookie, teamId }) =>
    h.delete(`${await registerAcme(h, cookie, teamId)}/operations`, {
      cookie,
      origin: ATTACKER,
    }),
  [`DELETE ${OPERATIONS} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(OPERATIONS, teamId, keyId).replace("{name}", "nothing"), {
      cookie,
    }),

  [`DELETE ${OWN_ONE} 204`]: async ({ h, cookie, teamId }) =>
    h.delete(await registerAcme(h, cookie, teamId), { cookie }),
  [`DELETE ${OWN_ONE} 401`]: async ({ h, cookie, teamId }) =>
    h.delete(await registerAcme(h, cookie, teamId)),
  [`DELETE ${OWN_ONE} 403`]: async ({ h, cookie, teamId }) =>
    h.delete(await registerAcme(h, cookie, teamId), {
      cookie,
      origin: ATTACKER,
    }),
  [`DELETE ${OWN_ONE} 404`]: ({ h, cookie, teamId, keyId }) =>
    h.delete(at(OWN_ONE, teamId, keyId).replace("{name}", "nothing"), {
      cookie,
    }),
  [`DELETE ${OWN_ONE} 409`]: async ({ h, cookie, teamId }) => {
    const path = await registerAcme(h, cookie, teamId);
    const opened = await h.post(
      `/v1/teams/${teamId}/connection-links`,
      { provider: ACME.name },
      { cookie },
    );
    const { url } = await json<{ url: string }>(opened);
    await h.post(
      `/v1/connection-links/${url.slice(url.lastIndexOf("/") + 1)}/api-key`,
      { secret: { key: "acme-key-0123456789" } },
      { cookie },
    );
    return h.delete(path, { cookie });
  },
};

interface Operation {
  readonly responses: Readonly<
    Record<
      string,
      {
        readonly content?: {
          readonly "application/json": { readonly schema: { $ref: string } };
        };
      }
    >
  >;
}
// The contract is read as the document it is, whatever its operations are.
const operations = (path: string): Record<string, Operation | undefined> =>
  (management.paths as unknown as Record<string, Record<string, Operation>>)[
    path
  ] ?? {};

/** The schema the contract gives an answer, or `null` for an answer with no body. */
function schemaOf(answer: string): ManagementSchema | null {
  const [method = "", path = "", status = ""] = answer.split(" ");
  const ref =
    operations(path)[method.toLowerCase()]?.responses[status]?.content?.[
      "application/json"
    ].schema.$ref;
  return ref === undefined ? null : (ref.split("/").pop() as ManagementSchema);
}

/**
 * A team of its own, as its owner, with a key, and what an answer is asked for with. Made once for
 * the answers that change nothing, and again for each that does: the refusals and the reads leave
 * the team as it was, so each of them need not have a team made for it.
 */
async function prepare(h: ReturnType<typeof harness>): Promise<Given> {
  const owner = await h.person();
  const teamId = await startTeam(h, owner);
  const { id: keyId } = await makeKey(h, teamId, owner);
  const link = async () => {
    const opened = await h.post(
      `/v1/teams/${teamId}/connection-links`,
      { provider: "serper" },
      { cookie: owner.cookie },
    );
    const { url } = await json<{ url: string }>(opened);
    return url.slice(url.lastIndexOf("/") + 1);
  };
  const connection = async () => {
    const made = await h.post(
      `/v1/connection-links/${await link()}/api-key`,
      SECRET,
      { cookie: owner.cookie },
    );
    return (await json<{ id: string }>(made)).id;
  };
  const member = async () => {
    const added = await addMember(h, teamId, owner);
    return { id: added.memberId, cookie: added.person.cookie };
  };
  const invitation = async () => {
    const person = await h.person();
    const made = await h.post(
      `/v1/teams/${teamId}/invitations`,
      { email: person.email, role: "member" },
      { cookie: owner.cookie },
    );
    const { id } = await json<{ id: string }>(made);
    return { id, email: person.email, cookie: person.cookie };
  };
  const call = async () => {
    const { key } = await makeKey(h, teamId, owner);
    const made = await h.post("/v1/calls", search({ q: "" }), {
      authorization: `Bearer ${key}`,
    });
    return (await json<{ call_id: string }>(made)).call_id;
  };
  const grant = async () => {
    const authorization = new Authorization(h, await registered(h), owner);
    await authorization.approve(teamId);
    const listed = await json<{ grants: { id: string }[] }>(
      await h.get(`/v1/teams/${teamId}/grants`, { cookie: owner.cookie }),
    );
    return listed.grants.at(-1)?.id ?? "";
  };
  return {
    h,
    cookie: owner.cookie,
    teamId,
    keyId,
    link,
    connection,
    member,
    invitation,
    call,
    grant,
  };
}

/**
 * Whether asking for an answer changes what the team has, so that the team is not left as the next
 * answer expects it: a write that was done, and what registers the team's own provider first,
 * which a second registration of the same name refuses.
 */
function changes(answer: string): boolean {
  const [method = "", path = "", status = ""] = answer.split(" ");
  return (
    (method !== "GET" && Number(status) < 300) ||
    path.startsWith("/v1/teams/{team_id}/providers")
  );
}

test("a stale private approval request cannot start a team grant", async () => {
  const { h, cookie, teamId } = await prepare(harness());
  const o = withOAuth(h);
  const { token } = await approvalOf(o, cookie, teamId);
  const response = await o.post(
    `/v1/connection-links/${token}/approval?access=personal`,
    undefined,
    { cookie },
  );
  expect(response.status).toBe(400);
});

let shared: Promise<Given> | undefined;

for (const [answer, ask] of Object.entries(asks)) {
  test(`${answer} is as the contract says`, async () => {
    const h = harness();
    if (!changes(answer) && shared === undefined) shared = prepare(h);
    const given =
      changes(answer) || shared === undefined ? await prepare(h) : await shared;
    const response = await ask(given);
    expect(response.status).toBe(Number(answer.split(" ")[2]));
    const schema = schemaOf(answer);
    if (schema === null) expect(await response.text()).toBe("");
    else
      expect(validateManagement(schema, await json(response))).toMatchObject({
        valid: true,
      });
  });
}

test("every answer the contract documents is asked for above", () => {
  const documented = Object.keys(management.paths).flatMap((path) =>
    Object.entries(operations(path)).flatMap(([method, operation]) =>
      operation?.responses === undefined
        ? []
        : Object.keys(operation.responses).map(
            (status) => `${method.toUpperCase()} ${path} ${status}`,
          ),
    ),
  );
  expect(Object.keys(asks).sort()).toEqual(documented.sort());
});
