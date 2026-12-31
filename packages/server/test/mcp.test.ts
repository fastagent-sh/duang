import { expect, test } from "vitest";
import {
  Authorization,
  registered,
  type Tokens,
} from "./support/authorization";
import { type Harness, useHarness } from "./support/harness";
import { connectMcp } from "./support/mcp";
import { search, setup } from "./support/serper";
import { json, startTeam } from "./support/teams";

const harness = useHarness();

interface Result {
  isError?: boolean;
  content: { type: string; text: string }[];
  structuredContent?: Record<string, unknown>;
}

const LIST = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });

/** A 2025 client's request for the tools, as the given caller and from the given origin. */
const listTools = (
  h: Harness,
  authorization: string | undefined,
  origin: string | null = null,
) =>
  h.request("POST", "/mcp", undefined, {
    origin,
    raw: LIST,
    ...(authorization === undefined ? {} : { authorization }),
    headers: { accept: "application/json, text/event-stream" },
  });

test("a client that can open a link for a person is asked to, and the call is made under a key of its own once the person has done what the link asks", async () => {
  const { h, owner, key, given } = await setup(harness, { connect: false });
  const links: string[] = [];
  const client = await connectMcp(h, key, async ({ url }) => {
    links.push(url);
    // The person follows the link and gives the team's key to Serper.
    const made = await h.post(
      `/v1/connection-links/${url.slice(url.lastIndexOf("/") + 1)}/api-key`,
      { secret: { key: "serper-key-0123456789" } },
      { cookie: owner.cookie },
    );
    expect(made.status).toBe(201);
    return { action: "accept" };
  });
  const result = (await client.callTool({
    name: "call",
    arguments: search({ idempotency_key: "after-a-person" }),
  })) as Result;

  expect(links).toHaveLength(1);
  expect(result.isError).toBeUndefined();
  expect(result.structuredContent).toMatchObject({ state: "succeeded" });
  expect(given.seen).toHaveLength(1);
  // The key the call was sent with still answers the call that ended waiting, as the API promises.
  const first = await h.post(
    "/v1/calls",
    search({ idempotency_key: "after-a-person" }),
    { authorization: `Bearer ${key}` },
  );
  expect(await json(first)).toMatchObject({ state: "needs_user_action" });
  expect(given.seen).toHaveLength(1);
});

test("a call is not made again when the person declines, and a client that cannot open a link is given it to pass on", async () => {
  const { h, key, given } = await setup(harness, { connect: false });
  const declining = await connectMcp(h, key, async () => ({
    action: "decline",
  }));
  const declined = (await declining.callTool({
    name: "call",
    arguments: search(),
  })) as Result;
  expect(declined.isError).toBeUndefined();
  expect(declined.structuredContent).toMatchObject({
    state: "needs_user_action",
  });

  const unable = await connectMcp(h, key);
  const told = (await unable.callTool({
    name: "call",
    arguments: search(),
  })) as Result;
  const link = (
    told.structuredContent?.user_action as { url: string } | undefined
  )?.url;
  expect(told.structuredContent).toMatchObject({ state: "needs_user_action" });
  expect(
    (told.structuredContent?.next_step as { message: string } | undefined)
      ?.message,
  ).toContain(link);
  expect(given.seen).toHaveLength(0);
});

test("a call repeated after its link has run out is not given to a client to open, and a model is told to call again under a new key", async () => {
  let later = 0;
  const { h, key } = await setup(harness, {
    connect: false,
    server: { now: () => Date.now() + later },
  });
  const opened: string[] = [];
  const client = await connectMcp(h, key, async ({ url }) => {
    opened.push(url);
    return { action: "decline" };
  });
  const arguments_ = search({ idempotency_key: "repeated" });
  await client.callTool({ name: "call", arguments: arguments_ });
  expect(opened).toHaveLength(1);

  // The link is good for ten minutes; the call is repeated after that.
  later = 60 * 60 * 1000;
  const repeated = (await client.callTool({
    name: "call",
    arguments: arguments_,
  })) as Result;
  expect(opened).toHaveLength(1);
  const message = (
    repeated.structuredContent?.next_step as { message: string } | undefined
  )?.message;
  expect(message).toContain("expired");
  expect(message).toContain("new idempotency_key");
});

test("a request without a key that is in force is refused with the challenge that starts a client's sign-in", async () => {
  const { h, key } = await setup(harness);
  for (const authorization of [undefined, "Bearer not-a-key", `Basic ${key}`]) {
    const response = await listTools(h, authorization);
    expect(response.status, String(authorization)).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      'resource_metadata="http://localhost:3000/.well-known/oauth-protected-resource/mcp"',
    );
  }
});

test("an access token is refused when it is not for the MCP server, or not for the use of its tools", async () => {
  const h = harness();
  const person = await h.person();
  const teamId = await startTeam(h, person);
  const authorization = new Authorization(h, await registered(h), person);
  const { access_token } = await json<Tokens>(
    await authorization.redeem(await authorization.approve(teamId)),
  );
  const used = async (change: string) => {
    await h.rows(
      `update teams.oauth_access_token set ${change} where reference_id = '${teamId}'`,
    );
    return (await listTools(h, `Bearer ${access_token}`)).status;
  };
  expect(await used("resources = array['http://localhost:3000/mcp']")).toBe(
    200,
  );
  expect(
    await used("resources = array['http://localhost:3000/elsewhere']"),
  ).toBe(401);
  await used("resources = array['http://localhost:3000/mcp']");
  expect(await used("scopes = array['offline_access']")).toBe(401);
});

test("a browser page of another origin is refused, and a request with no origin, as an agent's has none, is not", async () => {
  const { h, key } = await setup(harness);
  expect(
    (await listTools(h, `Bearer ${key}`, "https://evil.example")).status,
  ).toBe(403);
  expect((await listTools(h, `Bearer ${key}`, null)).status).toBe(200);
});

test("a key that uses tools too often is refused until the minute is over, before anything is asked", async () => {
  const { h, key, given } = await setup(harness, {
    server: { mcpToolCallsPerMinute: 2 },
  });
  const client = await connectMcp(h, key);
  for (const _ of [1, 2])
    expect(
      ((await client.callTool({ name: "call", arguments: search() })) as Result)
        .isError,
    ).toBeUndefined();
  const refused = (await client.callTool({
    name: "call",
    arguments: search(),
  })) as Result;
  expect(refused.isError).toBe(true);
  expect(refused.structuredContent).toBeUndefined();
  expect(given.seen).toHaveLength(2);
});

test("MCP parity: inspect filters by method, discover/routing normalize provider casing, and call dry_run executes with zero side effects", async () => {
  const { h, teamId, key, given } = await setup(harness, { shipped: true });
  const client = await connectMcp(h, key);

  // Case-insensitive provider in discover
  const discovered = (await client.callTool({
    name: "discover",
    arguments: { provider: "Serper" },
  })) as Result;
  expect(discovered.isError).toBeUndefined();
  expect(
    (discovered.structuredContent as { provider?: { name?: string } })?.provider
      ?.name,
  ).toBe("serper");

  // inspect with method filter succeeds for matching method and returns 422 for wrong method / capability
  const inspectedPost = (await client.callTool({
    name: "inspect",
    arguments: { id: "google.serper.dev/search", method: "post" },
  })) as Result;
  expect(inspectedPost.isError).toBeUndefined();
  expect(
    (
      inspectedPost.structuredContent as { methods?: { method: string }[] }
    )?.methods?.map((m) => m.method),
  ).toEqual(["POST"]);

  const inspectedWrongMethod = (await client.callTool({
    name: "inspect",
    arguments: { id: "google.serper.dev/search", method: "GET" },
  })) as Result;
  expect(inspectedWrongMethod.isError).toBe(true);
  expect(inspectedWrongMethod.content[0]?.text).toContain("available: POST");

  const inspectedCapMethod = (await client.callTool({
    name: "inspect",
    arguments: { id: "google.serp.organic", method: "POST" },
  })) as Result;
  expect(inspectedCapMethod.isError).toBe(true);
  expect(inspectedCapMethod.content[0]?.text).toContain("not a capability");

  const nativePreview = (await client.callTool({
    name: "call",
    arguments: { ...search({ q: 42 }), dry_run: true },
  })) as Result;
  expect(nativePreview.structuredContent).toMatchObject({
    ok: true,
    warnings: [
      { code: "invalid_type", at: "/request/body/q" },
      { code: "automatic_pagination_unavailable" },
    ],
  });

  // call with dry_run=true and mixed-case routing.providers makes zero upstream requests and records zero calls
  const dryRun = (await client.callTool({
    name: "call",
    arguments: {
      capability: "google.serp.organic",
      input: { query: "duang" },
      routing: { providers: ["Serper"] },
      dry_run: true,
    },
  })) as Result;
  expect(dryRun.isError).toBeUndefined();
  expect(
    (dryRun.structuredContent as { provider?: string; access?: string })
      ?.provider,
  ).toBe("serper");
  expect(given.seen).toHaveLength(0);
  const rows = await h.rows(
    `select count(*)::int as n from calls.calls where team_id = '${teamId}'`,
  );
  expect(rows[0]?.n).toBe(0);

  // connect_account creates a connect link proactively (reusing on repeat) and suggests on typo
  const firstLink = (await client.callTool({
    name: "connect_account",
    arguments: { provider: "Serper" },
  })) as Result;
  expect(firstLink.isError).toBeUndefined();
  const firstUrl = (firstLink.structuredContent as { url?: string })?.url;
  expect(firstUrl).toMatch(/^https?:\/\/[^/]+\/connect\/[a-z0-9]+$/);

  const reusedLink = (await client.callTool({
    name: "connect_account",
    arguments: { provider: "serper" },
  })) as Result;
  expect(reusedLink.isError).toBeUndefined();
  expect((reusedLink.structuredContent as { url?: string })?.url).toBe(
    firstUrl,
  );

  const typoLink = (await client.callTool({
    name: "connect_account",
    arguments: { provider: "serpr" },
  })) as Result;
  expect(typoLink.isError).toBe(true);
  expect(typoLink.content[0]?.text).toContain("serper");
});
