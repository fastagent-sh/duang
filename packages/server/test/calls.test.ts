import { definitions as capabilityDefinitions } from "@duang-ai/capabilities";
import { compileCapability, compileProvider } from "@duang-ai/engine/compile";
import type { MicroUsd } from "@duang-ai/engine/money";
import { brightData } from "@duang-ai/providers/bright-data";
import { canopyapi } from "@duang-ai/providers/canopyapi";
import { hunter } from "@duang-ai/providers/hunter";
import { openMeteo } from "@duang-ai/providers/open-meteo";
import { stripe } from "@duang-ai/providers/stripe";
import { tavily } from "@duang-ai/providers/tavily";
import { expect, test } from "vitest";
import { expirePendingCalls, redactSecret } from "../src/index";
import { connect } from "./support/database";
import { SERPER } from "./support/default-catalog";
import { Harness, type HarnessOptions, useHarness } from "./support/harness";
import {
  connectKey,
  KEY,
  SEARCH_URL,
  search,
  setup as setupTeam,
  supplier,
} from "./support/serper";
import { json, makeKey, startTeam } from "./support/teams";

const harness = useHarness();

const setup = (options: Parameters<typeof setupTeam>[1] = {}) =>
  setupTeam(harness, options);

test("a native Stripe write preserves new nested line item fields before sending a single form to the selected account", async () => {
  const h0 = harness();
  const owner = await h0.person();
  const teamId = await startTeam(h0, owner);
  const { key } = await makeKey(h0, teamId, owner);
  const seen: { type: string | null; body: string }[] = [];
  const h = new Harness(h0.databaseURL, {
    catalog: {
      providers: [compileProvider(stripe, { trusted: true })],
      capabilities: [],
    },
    fetch: async (request) => {
      seen.push({
        type: request.headers.get("content-type"),
        body: await request.text(),
      });
      throw new Error("Stop at the outbound boundary");
    },
  });
  const account = await connectKey(
    h,
    teamId,
    owner.cookie,
    "stripe",
    crypto.randomUUID(),
  );
  const request = {
    method: "POST",
    url: "https://api.stripe.com/v1/checkout/sessions",
    body: {
      mode: "new_mode",
      success_url: "https://shop.example.test/ok?session={CHECKOUT_SESSION_ID}",
      line_items: [{ price: "price_Example", quantity: 2, new_option: "yes" }],
      metadata: { order: "sample & test" },
    },
  };
  const headers = { authorization: `Bearer ${key}` };
  const call = { request, account, idempotency_key: "checkout-form" };
  const preview = await json<{ warnings: unknown[] }>(
    await h.post("/v1/calls/dry-run", call, headers),
  );
  expect(preview).toMatchObject({
    ok: true,
    effect: "write",
    access: "team_account",
  });
  expect(preview.warnings).toContainEqual(
    expect.objectContaining({ code: "invalid_enum", at: "/request/body/mode" }),
  );
  expect(preview.warnings).toContainEqual(
    expect.objectContaining({
      code: "unknown_parameter",
      at: "/request/body/line_items/0",
    }),
  );
  expect(JSON.stringify(preview.warnings)).not.toMatch(
    /new_mode|new_option|sample|order/,
  );
  const invalid = {
    request: { ...request, headers: { "content-type": "application/json" } },
    account,
    idempotency_key: "invalid-form",
  };
  for (const path of ["/v1/calls/dry-run", "/v1/calls"]) {
    for (const bad of [
      { request, account },
      {
        ...call,
        idempotency_key: "ambiguous",
        request: {
          ...request,
          body: { ...request.body, "line_items[0][quantity]": 3 },
        },
      },
    ])
      expect(await json(await h.post(path, bad, headers))).toMatchObject({
        error: { code: "invalid_input" },
      });
    expect(await json(await h.post(path, invalid, headers))).toMatchObject({
      error: {
        code: "invalid_input",
        fields: [{ at: "/request/headers/content-type" }],
      },
    });
  }
  expect(seen).toHaveLength(0);
  for (let i = 0; i < 2; i++)
    expect(await json(await h.post("/v1/calls", call, headers))).toMatchObject({
      warnings: preview.warnings,
    });
  expect(seen).toHaveLength(1);
  expect(seen[0]?.type).toBe("application/x-www-form-urlencoded");
  expect(Object.fromEntries(new URLSearchParams(seen[0]?.body))).toEqual({
    mode: "new_mode",
    success_url: request.body.success_url,
    "line_items[0][price]": "price_Example",
    "line_items[0][quantity]": "2",
    "line_items[0][new_option]": "yes",
    "metadata[order]": "sample & test",
  });

  const form =
    "mode=payment&success_url=https%3A%2F%2Fshop.example.test%2Fdone&line_items[0][price]=price_Example&line_items[0][quantity]=2&metadata[0]=a%20b";
  const encoded = (payload: string, bytes: boolean) => ({
    account,
    idempotency_key: crypto.randomUUID(),
    request: {
      method: request.method,
      url: request.url,
      headers: {
        "content-type": "application/x-www-form-urlencoded; charset=utf-8",
      },
      ...(bytes ? { body_base64: btoa(payload) } : { body: payload }),
    },
  });
  for (const bytes of [false, true]) {
    const good = encoded(form, bytes);
    expect(
      await json(await h.post("/v1/calls/dry-run", good, headers)),
    ).toMatchObject({ ok: true });
    await h.post("/v1/calls", good, headers);
    for (const bad of [
      `${form}&line_items[0][quantity]=1`,
      form.replace("quantity]=2", "quantity]=0.999999999999999999"),
      form.replaceAll("[0]", "[999999999]"),
      `${form}&metadata=conflict`,
      `${form}&metadata[broken]=%FF`,
      `${form}&metadata[__proto__]=x`,
    ]) {
      const invalid = encoded(bad, bytes);
      for (const path of ["/v1/calls/dry-run", "/v1/calls"])
        expect(await json(await h.post(path, invalid, headers))).toMatchObject({
          error: { code: "invalid_input" },
        });
    }
  }
  expect(seen.slice(1).map((entry) => entry.body)).toEqual([form, form]);
});

test("a sole team connection sends extended native input unchanged but cannot loosen a capability or supply credentials", async () => {
  const observations: unknown[] = [];
  const { h, key, given } = await setup({
    shipped: true,
    server: {
      observeNativeSchema: (event) => {
        observations.push(event);
        throw new Error("observer unavailable");
      },
    },
  });
  const headers = { authorization: `Bearer ${key}` };
  const request = {
    method: "POST",
    url: SEARCH_URL,
    query: { new_flag: true },
    body: { num: 0, autocorrect: "auto", new_option: { enabled: true } },
  };
  for (const path of ["/v1/calls/dry-run", "/v1/calls"]) {
    for (const body of [
      {
        capability: "google.serp.organic",
        input: { query: "duang", extra: true },
      },
      { request: { ...request, headers: { "X-API-Key": "forbidden" } } },
    ])
      expect(await json(await h.post(path, body, headers))).toMatchObject({
        error: { code: "invalid_input" },
      });
    expect(given.seen).toHaveLength(0);
    const response = await h.post(path, { request }, headers);
    expect(response.status).toBe(200);
    const result = await json<{ warnings: unknown[] }>(response);
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "out_of_range",
          at: "/request/body/num",
        }),
        expect.objectContaining({
          code: "invalid_type",
          at: "/request/body/autocorrect",
        }),
        expect.objectContaining({
          code: "missing_required",
          at: "/request/body/q",
        }),
        expect.objectContaining({
          code: "unknown_parameter",
          at: "/request/query",
        }),
        expect.objectContaining({
          code: "automatic_pagination_unavailable",
          at: "/request",
        }),
      ]),
    );
    expect(result).not.toHaveProperty("next_page");
  }
  expect(given.seen).toHaveLength(1);
  expect(given.seen[0]?.url).toBe(`${SEARCH_URL}?new_flag=true`);
  expect(JSON.parse(given.seen[0]?.body ?? "")).toEqual(request.body);
  expect(observations).toEqual([{ schema: "mismatch", upstream: "http_2xx" }]);
  const post = (body: unknown) =>
    h.post(
      "/v1/calls",
      { request: { method: "POST", url: SEARCH_URL, body } },
      headers,
    );
  const extended = { q: "books", private_typo: "private_value" };
  const open = await json(await post(extended));
  expect(open).toMatchObject({
    state: "succeeded",
    warnings: [{ code: "unknown_parameter", at: "/request/body" }],
    next_page: { body: { ...extended, page: 2 } },
  });
  expect(await json(await post({ q: "books" }))).not.toHaveProperty("warnings");
  given.answer = () => Response.json({}, { status: 400 });
  expect(await json(await post(extended))).toMatchObject({
    state: "failed",
    warnings: [{ code: "unknown_parameter", at: "/request/body" }],
  });
  expect(observations.slice(1)).toEqual([
    { schema: "unknown_parameter", upstream: "http_2xx" },
    { schema: "matched", upstream: "http_2xx" },
    { schema: "unknown_parameter", upstream: "http_4xx" },
  ]);
});

test("only the selected team's request can exceed a published range; anonymous calls remain strict", async () => {
  const { h0, teamId, owner, key } = await setup({ connect: false });
  const urls: string[] = [];
  const h = new Harness(h0.databaseURL, {
    catalog: {
      providers: [hunter, openMeteo].map((one) =>
        compileProvider(one, { trusted: true }),
      ),
      capabilities: capabilityDefinitions.map(compileCapability),
    },
    fetch: async (request) => {
      urls.push(request.url);
      throw new Error("Stop at the outbound boundary");
    },
  });
  const account = await connectKey(
    h,
    teamId,
    owner.cookie,
    "hunter",
    crypto.randomUUID(),
  );
  const headers = { authorization: `Bearer ${key}` };
  const url =
    "https://api.hunter.io/v2/email-finder?domain=example.org&full_name=Jane%20Doe&max_duration=21";
  const call = { account, request: { method: "GET", url } };
  for (const path of ["/v1/calls/dry-run", "/v1/calls"]) {
    for (const bad of [
      {
        ...call,
        request: { ...call.request, headers: { Accept: "text/plain" } },
      },
      {
        request: {
          method: "GET",
          url: "https://api.open-meteo.com/v1/forecast?latitude=999&longitude=0",
        },
      },
    ])
      expect(await json(await h.post(path, bad, headers))).toMatchObject({
        error: { code: "invalid_input" },
      });
  }
  expect(
    await json(await h.post("/v1/calls/dry-run", call, headers)),
  ).toMatchObject({ ok: true, access: "team_account", account });
  expect(urls).toEqual([]);
  await h.post("/v1/calls", call, headers);
  expect(urls).toEqual([url]);
});

test.each([false, true])(
  "deployment payment (billed connection: %s) refuses stale or unknown input before pricing and enforces the cost cap",
  async (billed) => {
    let prices = 0;
    const { h, key, given, teamId, owner } = await setup({
      connect: false,
      server: {
        procurement: {
          billsConnection: async () => billed,
          offers: async () => true,
          price: async () => {
            prices++;
            return 1500 as MicroUsd;
          },
          async reserve() {
            throw new Error("must not reserve");
          },
          async charge() {
            throw new Error("must not charge");
          },
          async settle() {},
          async balance() {
            return 0 as MicroUsd;
          },
          async secret() {
            return undefined;
          },
        },
      },
    });
    const account = billed
      ? await connectKey(h, teamId, owner.cookie, "serper", crypto.randomUUID())
      : undefined;
    for (const path of ["/v1/calls/dry-run", "/v1/calls"]) {
      const post = (body: unknown) =>
        h.post(
          path,
          {
            account,
            max_cost_usd: "0",
            request: { method: "POST", url: SEARCH_URL, body },
          },
          { authorization: `Bearer ${key}` },
        );
      for (const body of [
        { q: "duang", num: 0 },
        { q: "duang", extra: true },
      ])
        expect(await json(await post(body))).toMatchObject({
          error: { code: "invalid_input" },
        });
      expect(await json(await post({ q: "duang" }))).toMatchObject({
        error: { code: "cost_limit_exceeded" },
      });
    }
    expect(prices).toBe(2);
    expect(given.seen).toHaveLength(0);
  },
);

test("two requests with one key at once run once", async () => {
  const { call, given } = await setup();
  const gate = Promise.withResolvers<void>();
  given.onRequest = () => gate.promise;
  const first = call(search({ idempotency_key: "race" }));
  // The first is waiting on the supplier; its call is stored and running.
  while (given.seen.length === 0) await new Promise((r) => setTimeout(r, 5));
  const second = await call(search({ idempotency_key: "race" }));
  expect(second.status).toBe(409);
  expect(await json(second)).toMatchObject({
    error: { code: "idempotency_conflict", recovery: "retry" },
  });
  gate.resolve();
  expect((await first).status).toBe(200);
  expect(given.seen).toHaveLength(1);
});

// Plaintext credentials exist only inside the credential service. This reads every table, since the
// columns a call, a connection or an event has are what the storage chooses to write.
test("no table holds the credential a team connected, after a call has used it", async () => {
  const { call, h0 } = await setup();
  expect((await call(search())).status).toBe(200);
  const tables = await h0.rows(
    `SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema IN ('teams', 'calls') AND table_type = 'BASE TABLE'`,
  );
  const spellings = [
    KEY,
    Buffer.from(KEY).toString("hex"),
    Buffer.from(KEY).toString("base64"),
  ];
  let secrets = 0;
  for (const { table_schema, table_name } of tables) {
    const rows = await h0.rows(
      `SELECT row_to_json(t) AS row FROM "${table_schema}"."${table_name}" t`,
    );
    if (table_name === "secrets") secrets = rows.length;
    for (const spelling of spellings)
      expect(JSON.stringify(rows), String(table_name)).not.toContain(spelling);
  }
  // The scan is not vacuous: the credential is stored, and it is somewhere that was read.
  expect(secrets).toBeGreaterThan(0);
});

// Which of two providers that can both read a page is asked first decides who is paid and whose
// answer the caller gets, so a call goes by what the deployment said and not by the providers' names.
test("a capability is asked of its providers in the order the deployment gave", async () => {
  const h0 = harness();
  const owner = await h0.person();
  const teamId = await startTeam(h0, owner);
  const { key } = await makeKey(h0, teamId, owner);
  const providers = [SERPER, compileProvider(tavily, { trusted: true })];
  const capabilities = capabilityDefinitions.map(compileCapability);
  for (const provider of ["serper", "tavily"])
    await connectKey(
      new Harness(h0.databaseURL, { catalog: { providers, capabilities } }),
      teamId,
      owner.cookie,
      provider,
      `${provider}-key-0123`,
    );
  const asked = async (capabilityOrder?: Record<string, readonly string[]>) => {
    const { given, upstream } = supplier();
    const h = new Harness(h0.databaseURL, {
      fetch: upstream,
      catalog: { providers, capabilities },
      ...(capabilityOrder === undefined ? {} : { capabilityOrder }),
    });
    await h.post(
      "/v1/calls",
      { capability: "web.page.read", input: { url: "https://example.com" } },
      { authorization: `Bearer ${key}` },
    );
    // What a call asked first, and what the capability's page tells a member it asks.
    const page = await h.get(`/v1/teams/${teamId}/capabilities/web.page.read`, {
      cookie: owner.cookie,
    });
    const { serving } = await json<{ serving: { provider: string }[] }>(page);
    return {
      first: new URL(given.seen[0]?.url ?? "https://none.invalid").hostname,
      listed: serving.map((one) => one.provider),
    };
  };
  expect(await asked()).toEqual({
    first: "scrape.serper.dev",
    listed: ["serper", "tavily"],
  });
  expect(await asked({ "web.page.read": ["tavily", "serper"] })).toEqual({
    first: "api.tavily.com",
    listed: ["tavily", "serper"],
  });
});

// Read-only capabilities fall back across providers on both connection refusals and timeouts
// (`outcome_unknown`), recording each attempt's state; native requests stop after one attempt.
test("a read-only capability falls back on connection refusal and timeout, recording each attempt", async () => {
  const h0 = harness();
  const owner = await h0.person();
  const teamId = await startTeam(h0, owner);
  const { key } = await makeKey(h0, teamId, owner);
  const providers = [SERPER, compileProvider(tavily, { trusted: true })];
  const capabilities = capabilityDefinitions.map(compileCapability);
  for (const provider of ["serper", "tavily"])
    await connectKey(
      new Harness(h0.databaseURL, { catalog: { providers, capabilities } }),
      teamId,
      owner.cookie,
      provider,
      `${provider}-key-0123`,
    );
  const failing = async (error: Error) => {
    const { given, upstream } = supplier(() => {
      throw error;
    });
    const h = new Harness(h0.databaseURL, {
      fetch: upstream,
      catalog: { providers, capabilities },
    });
    const answer = await h.post(
      "/v1/calls",
      { capability: "web.page.read", input: { url: "https://example.com" } },
      { authorization: `Bearer ${key}` },
    );
    return {
      ...(await json<{ error: { code: string; recovery: string } }>(answer)),
      asked: given.seen.length,
    };
  };
  // A refused connection, as `fetch` reports it: wrapped, with the code on the cause.
  const refused = new TypeError("fetch failed", {
    cause: Object.assign(new Error("connect ECONNREFUSED"), {
      code: "ECONNREFUSED",
    }),
  });
  // Each provider's attempt says why it failed, which `all_providers_failed` alone does not.
  expect(await failing(refused)).toMatchObject({
    asked: 2,
    error: { code: "all_providers_failed", recovery: "retry" },
    attempts: [
      { provider: "serper", state: "failed", error: "provider_unavailable" },
      { provider: "tavily", state: "failed", error: "provider_unavailable" },
    ],
  });
  // Read-only capabilities fall back across providers on `outcome_unknown`, recording each
  // timed-out attempt as `unknown` and concluding `outcome_unknown` if the last also times out.
  expect(await failing(new TypeError("fetch failed"))).toMatchObject({
    asked: 2,
    error: { code: "outcome_unknown", recovery: "check_outcome" },
    attempts: [
      { provider: "serper", state: "unknown" },
      { provider: "tavily", state: "unknown" },
    ],
  });
  // A request of the caller's own is told so too, so that it can be made again.
  const { call, given } = await setup({
    answer: () => {
      throw refused;
    },
  });
  expect(await json(await call(search()))).toMatchObject({
    state: "failed",
    error: { code: "provider_unavailable", recovery: "retry" },
  });
  expect(given.seen).toHaveLength(1);
});

// A capability asked for by a name that is nearly one is answered with the names it is closest to,
// never served as one of them (design §4).
test("a call to a capability that is not there names the closest ones", async () => {
  const { call } = await setup({ shipped: true });
  const answer = await call({
    capability: "google.serp.organik",
    input: { query: "duang" },
  });
  expect(answer.status).toBe(404);
  expect(await json(answer)).toMatchObject({
    error: {
      code: "unknown_operation",
      did_you_mean: ["google.serp.organic"],
    },
  });
});

// An agent picks among the providers of a capability by what inspect says of them, so a provider
// that has stopped answering the deployment's calls is told as such, from the calls themselves.
test("inspect says an operation whose provider stopped answering is in an outage", async () => {
  // Later than every other test's calls, so that only this test's are the latest.
  const later = 30 * 24 * 60 * 60 * 1000;
  const { h, key, call, given } = await setup({
    server: { now: () => Date.now() + later },
  });
  const health = async () =>
    (
      await json<{ methods: { health: { state: string } }[] }>(
        await h.get(
          `/v1/inspect?id=${encodeURIComponent("google.serper.dev/search")}`,
          { authorization: `Bearer ${key}` },
        ),
      )
    ).methods[0]?.health.state;
  given.answer = () => new Response("down", { status: 503 });
  for (const q of ["one", "two", "three"]) await call(search({ q }));
  expect(await health()).toBe("outage");
});

// A person who has just connected an account is asked to connect one again when the provider
// refused its key, and with no reason they would be sent through the same steps with no clue why.
test("a call whose connected key the provider refuses says why a person has to connect it again", async () => {
  const refused = await setup({
    shipped: true,
    answer: () => new Response("bad key", { status: 401 }),
  });
  const answered = await refused.call(search());
  expect(answered.status).toBe(403);
  expect(await json(answered)).toMatchObject({
    state: "needs_user_action",
    user_action: {
      kind: "connect_account",
      provider: "serper",
      reason: "credential_refused",
    },
  });
  // The connection stays unusable, so a later call, of the request or of a capability, says it too.
  for (const body of [
    search({ idempotency_key: "again" }),
    {
      capability: "google.serp.organic",
      input: { query: "duang" },
      idempotency_key: "capability",
    },
  ])
    expect(await json(await refused.call(body))).toMatchObject({
      state: "needs_user_action",
      user_action: { reason: "credential_refused" },
    });
  // A team that has connected nothing has no reason to be given.
  const unconnected = await setup({ connect: false });
  const asked = await json<{ user_action: Record<string, unknown> }>(
    await unconnected.call(search()),
  );
  expect(asked.user_action).toMatchObject({ kind: "connect_account" });
  expect(asked.user_action).not.toHaveProperty("reason");
});

// An agent that is not told what to do about a call that did not end in a result, from the command
// line as from a tool, is left with codes. A call that asks for it is told, as of when it is answered.
test("a call that needs a person, or whose outcome is unknown, is told what to do when it asks, and a link that has run out is not given", async () => {
  let later = 0;
  const unconnected = await setup({
    connect: false,
    server: { now: () => Date.now() + later },
  });
  const told = async (body: Record<string, unknown>) =>
    await json<{
      next_step?: { message: string };
      user_action?: { url: string };
    }>(await unconnected.call(body));
  const asked = await told(
    search({ idempotency_key: "k", include: ["next_step"] }),
  );
  expect(asked.next_step?.message).toContain(
    `Give them this link, wait until they say they have done it, then make the call again as a new call, with a new idempotency_key if it had one: ${asked.user_action?.url}`,
  );
  // Asking for it is not asking for another call: the same key repeated without it is the same call.
  expect((await told(search({ idempotency_key: "k" }))).user_action?.url).toBe(
    asked.user_action?.url,
  );
  // Not asked for, it is not given.
  expect(await told(search({ idempotency_key: "k2" }))).not.toHaveProperty(
    "next_step",
  );
  // The call repeated under its key is answered as it ended, with the link it had, after it has run out.
  later = 60 * 60 * 1000;
  const lapsed = await told(
    search({ idempotency_key: "k", include: ["next_step"] }),
  );
  expect(lapsed.next_step?.message).toContain(
    "Its link has expired, so do not give it to them",
  );
  expect(lapsed.next_step?.message).not.toContain(
    String(asked.user_action?.url),
  );
  // A call that is read is told too.
  const callId = (
    await json<{ call_id: string }>(
      await unconnected.call(search({ idempotency_key: "k3" })),
    )
  ).call_id;
  const read = async (query: string) =>
    json<{ next_step?: { message: string } }>(
      await unconnected.h.get(`/v1/calls/${callId}${query}`, {
        authorization: `Bearer ${unconnected.key}`,
      }),
    );
  expect((await read("?include=next_step")).next_step?.message).toContain(
    "needs a person",
  );
  expect(await read("")).not.toHaveProperty("next_step");

  // The reason an account cannot be used is said.
  const refused = await setup({
    shipped: true,
    answer: () => new Response("bad key", { status: 401 }),
  });
  const refusedAnswer = await json<{ next_step: { message: string } }>(
    await refused.call(search({ include: ["next_step"] })),
  );
  expect(refusedAnswer.next_step.message).toContain(
    "This call needs a person. serper refused the key connected to the team. Give them this link",
  );
  // And what to do when the provider did not answer, which no later reading of the call changes.
  const silent = await setup({
    answer: () => {
      throw new TypeError("fetch failed");
    },
  });
  const unknown = await json<{ next_step: { message: string } }>(
    await silent.call(search({ include: ["next_step"] })),
  );
  expect(unknown.next_step.message).toContain(
    "If the call only reads, make it again as a new call",
  );
  expect(unknown.next_step.message).toContain(
    "first look at what the provider has now",
  );
});

// A person follows the link an agent was given with nothing else to go by, so the page says what
// the agent was doing: what the call asked for, and not what it sent, which can hold keys.
test("the link a call is sent to says what the call asked for, without the query of its address", async () => {
  const { h, owner, call } = await setup({ connect: false, shipped: true });
  const wanted = async (body: unknown) => {
    const answer = await json<{ user_action: { url: string } }>(
      await call(body),
    );
    const { url } = answer.user_action;
    return (
      await json<{ wanted: string | null }>(
        await h.get(
          `/v1/connection-links/${url.slice(url.lastIndexOf("/") + 1)}`,
          { cookie: owner.cookie },
        ),
      )
    ).wanted;
  };
  expect(
    await wanted({
      request: {
        method: "POST",
        url: `${SEARCH_URL}?api_key=a-secret-in-a-query`,
        body: { q: "duang" },
      },
      idempotency_key: "request",
    }),
  ).toBe(`POST ${SEARCH_URL}`);
  // The link is the team's one for the provider, so it says what the latest call asked for.
  expect(
    await wanted({
      capability: "google.serp.organic",
      input: { query: "duang" },
      idempotency_key: "capability",
    }),
  ).toBe("google.serp.organic");
});

test("inspect of an id that is not there names the closest ones", async () => {
  const { h, key } = await setup({ shipped: true });
  const asked = (id: string) =>
    h.get(`/v1/inspect?id=${encodeURIComponent(id)}`, {
      authorization: `Bearer ${key}`,
    });
  const capability = await asked("google.serp.organik");
  expect(capability.status).toBe(404);
  expect(await json(capability)).toEqual({
    error: "not_found",
    did_you_mean: ["google.serp.organic"],
  });
  expect(await json(await asked("google.serper.dev/serch"))).toMatchObject({
    error: "not_found",
    did_you_mean: expect.arrayContaining(["google.serper.dev/search"]),
  });
});

test("discover of a common domain or platform word suggests the matching topic", async () => {
  const { h, key } = await setup({ shipped: true });
  const asked = async (name: string) => {
    const res = await h.get(
      `/v1/discover?provider=${encodeURIComponent(name)}`,
      {
        authorization: `Bearer ${key}`,
      },
    );
    expect(res.status).toBe(404);
    return json<{ error: string; did_you_mean?: string[] }>(res);
  };
  expect((await asked("sales")).did_you_mean?.[0]).toBe("gtm");
  expect((await asked("companies")).did_you_mean?.[0]).toBe("gtm");
  expect((await asked("reddit")).did_you_mean?.[0]).toBe("social");
  expect((await asked("x")).did_you_mean?.[0]).toBe("social");
});

test("whoami includes team_name and balance_usd when deployment procurement reports a balance", async () => {
  const offered = {
    offers: async () => false,
    price: async () => 0 as MicroUsd,
    balance: async () => 12_500_000 as MicroUsd,
  } as unknown as NonNullable<HarnessOptions["procurement"]>;
  const { h, key, teamId } = await setup({
    shipped: true,
    connect: false,
    server: { procurement: offered },
  });
  const res = await h.get("/v1/whoami", { authorization: `Bearer ${key}` });
  expect(res.status).toBe(200);
  expect(await json(res)).toMatchObject({
    team_id: teamId,
    balance_usd: "12.5",
  });
});

// A caller cannot work out what a call would hold from the price of what it asks for, so a call
// refused for its cost limit says what the limit would have to be.
test("a call refused for its cost limit says what it would hold", async () => {
  const offered = {
    offers: async () => true,
    price: async () => 1500 as MicroUsd,
    secret: async () => undefined,
  } as unknown as NonNullable<HarnessOptions["procurement"]>;
  const { call } = await setup({
    shipped: true,
    connect: false,
    server: { procurement: offered },
  });
  const answer = await call({
    capability: "google.serp.organic",
    input: { query: "duang" },
    max_cost_usd: "0.000001",
  });
  expect(await json(answer)).toMatchObject({
    state: "failed",
    error: {
      code: "cost_limit_exceeded",
      charged: false,
      fields: [
        {
          at: "/max_cost_usd",
          problem: expect.stringContaining("USD 0.0015"),
        },
      ],
    },
  });
});

// What a call would cost is shown before it is made, in dollars and never in a provider's units, and
// only where the deployment charges for it: a team served by its own account is not shown the
// deployment's price. Whose account it is says whether a call can be made at all, which a price of
// null does not; and a price held for what a provider counts is said to be its most.
test("inspect gives what a call with each example would cost, where the deployment serves it", async () => {
  const offered = {
    offers: async () => true,
    price: async () => 1500 as MicroUsd,
    secret: async () => undefined,
  } as unknown as NonNullable<HarnessOptions["procurement"]>;
  const priceOf = async (connect: boolean, sold = true) => {
    const { h, key } = await setup({
      shipped: true,
      connect,
      ...(sold ? { server: { procurement: offered } } : {}),
    });
    const found = await json<{
      operations: { access: string; price: unknown }[];
    }>(
      await h.get("/v1/inspect?id=google.serp.organic", {
        authorization: `Bearer ${key}`,
      }),
    );
    const [first] = found.operations;
    return { access: first?.access, price: first?.price };
  };
  expect(await priceOf(false)).toEqual({
    access: "deployment_account",
    // Serper says in each answer how many credits it took, which is what is charged.
    price: {
      charged_by: "use",
      examples: [
        { example: 0, usd: "0.0015" },
        { example: 1, usd: "0.0015" },
      ],
    },
  });
  expect(await priceOf(true)).toEqual({ access: "team_account", price: null });
  expect(await priceOf(false, false)).toEqual({
    access: "connect_first",
    price: null,
  });
});

test("multiple accounts for one provider require explicit account or manual default, and /v1/accounts lists them", async () => {
  const offered = {
    offers: async () => true,
    price: async () => 1500 as MicroUsd,
    secret: async () => undefined,
  } as unknown as NonNullable<HarnessOptions["procurement"]>;
  const { h, teamId, owner, key, call } = await setup({
    server: { procurement: offered },
  });
  await connectKey(h, teamId, owner.cookie, "serper", "serper-second-key-9999");

  const listed = await json<{
    accounts: { id: string; provider: string; default: boolean }[];
  }>(
    await h.get("/v1/accounts?provider=serper", {
      authorization: `Bearer ${key}`,
    }),
  );
  expect(listed.accounts).toHaveLength(2);
  expect(listed.accounts.every((one) => !one.default)).toBe(true);
  const ids = listed.accounts.map((one) => one.id);

  // Inspect exposes the connected accounts directly and never reports deployment pricing.
  const inspected = await json<{
    accounts: { id: string; default: boolean }[];
    methods: { price: unknown }[];
  }>(
    await h.get(
      `/v1/inspect?id=${encodeURIComponent("google.serper.dev/search")}`,
      { authorization: `Bearer ${key}` },
    ),
  );
  expect(inspected.accounts.map((one) => one.id)).toEqual(ids);
  expect(inspected.accounts.every((one) => !one.default)).toBe(true);
  expect(inspected.methods[0]?.price).toBeNull();

  const teamProvider = await json<{
    provider: { state: string; connection: { state: string } };
  }>(
    await h.get(`/v1/teams/${teamId}/providers/serper`, {
      cookie: owner.cookie,
    }),
  );
  expect(teamProvider.provider.state).toBe("connected");
  expect(teamProvider.provider.connection).toEqual({ state: "none" });

  // Without account or manual default, a call refuses and returns alternatives.
  const ambiguous = await call({
    request: {
      method: "POST",
      url: "https://google.serper.dev/search",
      body: { q: "duang" },
    },
  });
  expect(ambiguous.status).toBe(422);
  expect(await json(ambiguous)).toMatchObject({
    state: "failed",
    error: {
      code: "invalid_input",
      fields: [
        {
          at: "/account",
          problem: expect.stringContaining("/v1/accounts?provider=serper"),
        },
      ],
      alternatives: ids,
    },
  });

  // Passing explicit `account` succeeds with that account.
  const explicit = await call({
    request: {
      method: "POST",
      url: "https://google.serper.dev/search",
      body: { q: "duang" },
    },
    account: ids[1],
  });
  expect(explicit.status).toBe(200);
  expect(await json(explicit)).toMatchObject({
    state: "succeeded",
    served_by: { credential: "connection", connection: ids[1] },
  });

  // Manually choosing a default allows omitting `account`.
  const setDefault = await h.patch(
    `/v1/teams/${teamId}/connections/${ids[0]}`,
    { default: true },
    { cookie: owner.cookie },
  );
  expect(setDefault.status).toBe(200);
  const defaulted = await call({
    request: {
      method: "POST",
      url: "https://google.serper.dev/search",
      body: { q: "duang" },
    },
  });
  expect(defaulted.status).toBe(200);
  expect(await json(defaulted)).toMatchObject({
    state: "succeeded",
    served_by: { credential: "connection", connection: ids[0] },
  });
});

// Postgres transaction atomicity: when procurement.settle throws inside the save transaction,
// the call is rolled back (not left succeeded) and abandoned as outcome_unknown so the hold stays open.
test("procurement settlement shares the call-persistence Postgres transaction and rolls back on failure", async () => {
  const seenTx: boolean[] = [];
  const committedCalls: string[] = [];
  let shouldFail = false;
  const procurement = {
    offers: async () => true,
    price: async () => 1500 as MicroUsd,
    secret: async () => redactSecret({ key: "deployment-key" }),
    reserve: async () => ({ kind: "held" as const }),
    charge: async () => 1500 as MicroUsd,
    settle: async (
      given: { readonly callId: string },
      options?: {
        readonly tx?: unknown;
        readonly onCommitted?: (fn: () => void | Promise<void>) => void;
      },
    ) => {
      seenTx.push(options?.tx !== undefined);
      options?.onCommitted?.(() => {
        committedCalls.push(given.callId);
      });
      if (shouldFail) throw new Error("simulated_wallet_failure");
    },
    balance: async () => 10_000 as MicroUsd,
  } as unknown as NonNullable<HarnessOptions["procurement"]>;

  const { h, key, call, teamId, owner } = await setup({
    shipped: true,
    connect: false,
    server: { procurement },
  });

  const okRes = await call({
    request: {
      method: "POST",
      url: "https://google.serper.dev/search",
      body: { q: "duang" },
    },
  });
  expect(okRes.status).toBe(200);
  expect(seenTx).toEqual([true]);
  expect(committedCalls).toHaveLength(1);

  shouldFail = true;
  const failedRes = await call({
    request: {
      method: "POST",
      url: "https://google.serper.dev/search",
      body: { q: "duang-rollback" },
    },
  });
  expect(failedRes.status).toBe(500);
  expect(seenTx).toEqual([true, true]);
  expect(committedCalls).toHaveLength(1);
  expect(
    await json(
      await h.get(`/v1/teams/${teamId}/activity`, { cookie: owner.cookie }),
    ),
  ).toMatchObject({
    operations: [{ count: 2, failed: 1, charged_usd: "0.0015" }],
  });

  const listed = await json<{ calls: { state: string }[] }>(
    await h.get("/v1/calls", { authorization: `Bearer ${key}` }),
  );
  expect(listed.calls[0]?.state).toBe("failed");
});

test("inspect reports sync/async execution mode and POST wait_s=0 + GET /v1/calls/:id advances pending tasks in Postgres", async () => {
  let nowMs = Date.UTC(2026, 11, 4, 6, 0, 0);
  let polls = 0;
  const h0 = harness();
  const owner = await h0.person();
  const teamId = await startTeam(h0, owner);
  const { key } = await makeKey(h0, teamId, owner);
  const h = new Harness(h0.databaseURL, {
    catalog: {
      providers: [compileProvider(canopyapi), compileProvider(brightData)],
      capabilities: capabilityDefinitions.map(compileCapability),
    },
    capabilityOrder: {
      "amazon.product.get": ["canopyapi", "bright-data"],
      "amazon.products.search": ["canopyapi", "bright-data"],
      "amazon.seller.get": ["canopyapi", "bright-data"],
    },
    now: () => nowMs,
    fetch: async (request: Request) => {
      if (request.url.includes("/datasets/v3/trigger")) {
        return Response.json({ snapshot_id: "sd_pg_1" });
      }
      if (request.url.includes("/datasets/v3/progress/sd_pg_1")) {
        polls += 1;
        return Response.json({ status: polls >= 2 ? "ready" : "running" });
      }
      if (request.url.includes("/datasets/v3/snapshot/sd_pg_1")) {
        return Response.json([
          {
            asin: "B073JYC4XM",
            title: "SanDisk 128GB Ultra",
            url: "https://www.amazon.com/dp/B073JYC4XM",
            final_price: 31.5,
            currency: "USD",
          },
        ]);
      }
      throw new Error(`Unexpected upstream URL: ${request.url}`);
    },
  });
  await connectKey(h, teamId, owner.cookie, "bright-data", "bd-key-0123");

  // 1. inspect exposes execution: "sync" | "async" on both capability and operation views.
  const inspectedCap = await json<{
    operations: { provider: { name: string }; execution?: string }[];
  }>(
    await h.get("/v1/inspect?id=amazon.product.get", {
      authorization: `Bearer ${key}`,
    }),
  );
  const byProvider = new Map(
    inspectedCap.operations.map((op) => [op.provider.name, op.execution]),
  );
  expect(byProvider.get("canopyapi")).toBe("sync");
  expect(byProvider.get("bright-data")).toBe("async");

  const inspectedOp = await json<{
    methods: { method: string; execution?: string }[];
  }>(
    await h.get(
      `/v1/inspect?id=${encodeURIComponent("api.brightdata.com/datasets/v3/trigger?dataset_id=gd_l7q7dkf244hwjntr0&format=json")}`,
      { authorization: `Bearer ${key}` },
    ),
  );
  expect(inspectedOp.methods[0]?.execution).toBe("async");

  // 2. POST /v1/calls with wait_s: 0 returns 202 pending immediately with Location, Retry-After, and next_step.
  const submittedRes = await h.post(
    "/v1/calls",
    {
      capability: "amazon.product.get",
      input: { asin: "B073JYC4XM" },
      routing: { providers: ["bright-data"] },
      wait_s: 0,
      include: ["next_step"],
    },
    { authorization: `Bearer ${key}` },
  );
  expect(submittedRes.status).toBe(202);
  const submitted = await json<{
    call_id: string;
    state: string;
    poll_after_s: number;
    next_step?: { message: string };
  }>(submittedRes);
  expect(submitted.state).toBe("pending");
  expect(submittedRes.headers.get("location")).toBe(
    `/v1/calls/${submitted.call_id}`,
  );
  expect(submitted.next_step?.message).toContain(submitted.call_id);
  expect(submitted.next_step?.message).toContain("get_call");
  expect(polls).toBe(0);

  // 3. GET /v1/calls/:id before pollAfter does not hit upstream.
  nowMs += 2_000;
  const early = await json<{ state: string }>(
    await h.get(`/v1/calls/${submitted.call_id}?include=next_step`, {
      authorization: `Bearer ${key}`,
    }),
  );
  expect(early.state).toBe("pending");
  expect(polls).toBe(0);

  // 4. GET /v1/calls/:id at pollAfter polls once (still running).
  nowMs += 4_000;
  const running = await json<{
    state: string;
    next_step?: { message: string };
  }>(
    await h.get(`/v1/calls/${submitted.call_id}?include=next_step`, {
      authorization: `Bearer ${key}`,
    }),
  );
  expect(running.state).toBe("pending");
  expect(running.next_step?.message).toContain("get_call");
  expect(polls).toBe(1);

  // 5. Next GET /v1/calls/:id at pollAfter finishes, stores output, and clears pending_task in Postgres.
  nowMs += 5_000;
  const done = await json<{
    state: string;
    output?: { asin: string; title: string; price: number };
  }>(
    await h.get(`/v1/calls/${submitted.call_id}`, {
      authorization: `Bearer ${key}`,
    }),
  );
  expect(done.state).toBe("succeeded");
  expect(done.output).toMatchObject({
    asin: "B073JYC4XM",
    title: "SanDisk 128GB Ultra",
    price: 31.5,
  });
  expect(polls).toBe(2);

  const rows = await h0.rows(
    `SELECT status_kind, pending_task FROM calls.calls WHERE id = '${submitted.call_id}'`,
  );
  expect(rows[0]).toEqual({ status_kind: "succeeded", pending_task: null });
});

test("POST /v1/calls emits TypeID call_id in X-Request-Id and supports standard Idempotency-Key header", async () => {
  const { h, key, given } = await setup();
  const body = search();

  // 1. Header-only Idempotency-Key deduplicates replays and echoes TypeID in X-Request-Id.
  const firstRes = await h.post("/v1/calls", body, {
    authorization: `Bearer ${key}`,
    headers: { "idempotency-key": "hdr-key-1" },
  });
  expect(firstRes.status).toBe(200);
  const first = await json<{ call_id: string; state: string }>(firstRes);
  expect(first.call_id).toMatch(/^call_[0-7][0-9a-hjkmnp-tv-z]{25}$/);
  expect(firstRes.headers.get("x-request-id")).toBe(first.call_id);

  const replayRes = await h.post("/v1/calls", body, {
    authorization: `Bearer ${key}`,
    headers: { "idempotency-key": "hdr-key-1" },
  });
  expect(replayRes.status).toBe(200);
  const replay = await json<{ call_id: string }>(replayRes);
  expect(replay.call_id).toBe(first.call_id);
  expect(given.seen).toHaveLength(1);

  // 2. Matching header + body idempotency key is accepted as a replay.
  const bothMatch = await h.post(
    "/v1/calls",
    { ...body, idempotency_key: "hdr-key-1" },
    {
      authorization: `Bearer ${key}`,
      headers: { "idempotency-key": "hdr-key-1" },
    },
  );
  expect(bothMatch.status).toBe(200);
  expect((await json<{ call_id: string }>(bothMatch)).call_id).toBe(
    first.call_id,
  );

  // 3. Conflicting header vs body idempotency key fails fast with 422 and X-Request-Id.
  const conflictRes = await h.post(
    "/v1/calls",
    { ...body, idempotency_key: "body-key-other" },
    {
      authorization: `Bearer ${key}`,
      headers: { "idempotency-key": "hdr-key-1" },
    },
  );
  expect(conflictRes.status).toBe(422);
  const conflict = await json<{
    call_id: string;
    error: { code: string; fields?: { at: string; problem: string }[] };
  }>(conflictRes);
  expect(conflictRes.headers.get("x-request-id")).toBe(conflict.call_id);
  expect(conflict.call_id).toMatch(/^call_[0-7][0-9a-hjkmnp-tv-z]{25}$/);
  expect(conflict.error.fields).toContainEqual({
    at: "/idempotency_key",
    problem: "does not match the Idempotency-Key header",
  });

  // 4. Empty or blank Idempotency-Key header fails fast with 422 instead of 500.
  const blankHeader = await h.post("/v1/calls", body, {
    authorization: `Bearer ${key}`,
    headers: { "idempotency-key": "" },
  });
  expect(blankHeader.status).toBe(422);
});

test("expirePendingCalls expires abandoned pending calls past deadline, clears pending_task, and settles managed holds atomically", async () => {
  const h0 = harness();
  const owner = await h0.person();
  const teamId = await startTeam(h0, owner);
  const { key } = await makeKey(h0, teamId, owner);
  let nowMs = 1_900_000_000_000;
  const providers = [compileProvider(brightData, { trusted: true })];
  const capabilities = capabilityDefinitions.map(compileCapability);
  const { upstream } = supplier(() =>
    Response.json({ snapshot_id: "sd_abandoned" }, { status: 200 }),
  );
  const h = new Harness(h0.databaseURL, {
    fetch: upstream,
    catalog: { providers, capabilities },
    now: () => nowMs,
    procurement: {
      async offers() {
        return true;
      },
      async price() {
        return 50_000 as MicroUsd;
      },
      async reserve() {
        return { kind: "held" };
      },
      async charge() {
        return 0 as MicroUsd;
      },
      async settle() {},
      async balance() {
        return 1_000_000 as MicroUsd;
      },
      async secret() {
        return redactSecret({ key: "bd-test-key" });
      },
    },
  });

  const submitted = await json<{ call_id: string; state: string }>(
    await h.post(
      "/v1/calls",
      {
        capability: "amazon.product.get",
        input: { asin: "B073JYC4XM" },
        routing: { providers: ["bright-data"] },
        wait_s: 0,
      },
      { authorization: `Bearer ${key}` },
    ),
  );
  expect(submitted.state).toBe("pending");

  const conn = await connect(h0.databaseURL);
  try {
    const settled: {
      callId: string;
      attempt: number;
      held: number;
      charged: number;
    }[] = [];

    // Before the 24h deadline, the pending call is untouched.
    nowMs += 12 * 60 * 60 * 1000;
    const before = await expirePendingCalls(conn.db, {
      now: () => nowMs,
      onSettle: async (given) => {
        settled.push({
          callId: given.callId,
          attempt: given.attempt,
          held: given.held,
          charged: given.charged,
        });
      },
    });
    expect(before.expired).toBe(0);
    expect(settled).toEqual([]);

    // Past the 24h deadline, expirePendingCalls expires the call, clears pending_task, and settles hold.
    nowMs += 13 * 60 * 60 * 1000;
    const after = await expirePendingCalls(conn.db, {
      now: () => nowMs,
      onSettle: async (given) => {
        settled.push({
          callId: given.callId,
          attempt: given.attempt,
          held: given.held,
          charged: given.charged,
        });
      },
    });
    expect(after.expired).toBe(1);
    expect(settled).toEqual([
      {
        callId: submitted.call_id,
        attempt: 0,
        held: 50_000,
        charged: 0,
      },
    ]);

    const rows = await h0.rows(
      `SELECT status_kind, pending_task FROM calls.calls WHERE id = '${submitted.call_id}'`,
    );
    expect(rows[0]).toEqual({ status_kind: "failed", pending_task: null });

    // Running again is a no-op.
    const repeat = await expirePendingCalls(conn.db, {
      now: () => nowMs,
      onSettle: async (given) => {
        settled.push({
          callId: given.callId,
          attempt: given.attempt,
          held: given.held,
          charged: given.charged,
        });
      },
    });
    expect(repeat.expired).toBe(0);
    expect(settled).toHaveLength(1);
  } finally {
    await conn.close();
  }
});

test("POST /v1/calls/dry-run validates, resolves access and cost, and never writes calls or sends upstream", async () => {
  const { h, h0, key, teamId, given } = await setup({ shipped: true });
  const dryRun = (token: string, body: unknown) =>
    h.post("/v1/calls/dry-run", body, { authorization: `Bearer ${token}` });

  // 1. Valid native call with a connected team account
  const ok = await dryRun(key, search());
  expect(ok.status).toBe(200);
  expect(await json(ok)).toMatchObject({
    ok: true,
    kind: "request",
    provider: "serper",
    effect: "read",
    access: "team_account",
    estimated_max_cost_usd: "0",
  });

  // 1b. Valid capability call with a connected team account
  const okCap = await dryRun(key, {
    capability: "google.serp.organic",
    input: { query: "duang" },
  });
  expect(okCap.status).toBe(200);
  expect(await json(okCap)).toMatchObject({
    ok: true,
    kind: "capability",
    capability: "google.serp.organic",
    provider: "serper",
    effect: "read",
    access: "team_account",
    estimated_max_cost_usd: "0",
  });

  // 2. Invalid input returns 422 CallProblem with field errors
  const bad = await dryRun(key, {
    request: {
      method: "POST",
      url: SEARCH_URL,
      headers: { Authorization: "forbidden" },
    },
  });
  expect(bad.status).toBe(422);
  expect(await json(bad)).toMatchObject({
    state: "failed",
    error: { code: "invalid_input" },
  });

  // 3. Unconnected team reports connect_first without creating any link or call
  const otherOwner = await h0.person();
  const otherTeamId = await startTeam(h0, otherOwner);
  const { key: otherKey } = await makeKey(h0, otherTeamId, otherOwner);
  const needsAccount = await dryRun(otherKey, search());
  expect(needsAccount.status).toBe(200);
  expect(await json(needsAccount)).toMatchObject({
    ok: true,
    kind: "request",
    provider: "serper",
    access: "connect_first",
    needs_user_action: {
      kind: "connect_account",
      provider: "serper",
      reason: "no_connection",
    },
  });

  // 4. Side-effect invariant: zero upstream requests, zero rows written for either team
  expect(given.seen).toHaveLength(0);
  const rows = await h0.rows(
    `SELECT count(*)::int AS count FROM calls.calls WHERE team_id IN ('${teamId}', '${otherTeamId}')`,
  );
  expect(rows[0]).toEqual({ count: 0 });
});

test("POST /v1/accounts/connect opens and reuses a link, suggests close provider names, and blocks cross-team repairs", async () => {
  const { h, h0, key } = await setup({ shipped: true });
  const connectReq = (token: string, body: unknown) =>
    h.post("/v1/accounts/connect", body, { authorization: `Bearer ${token}` });

  // 1. First request creates a link (201); second reuses the pending link (200)
  const first = await connectReq(key, { provider: "serper" });
  expect(first.status).toBe(201);
  const firstBody = (await json(first)) as { url: string };
  expect(firstBody).toMatchObject({
    provider: "serper",
    url: expect.stringMatching(/\/connect\//),
    expires_at: expect.any(String),
  });

  const second = await connectReq(key, { provider: "serper" });
  expect(second.status).toBe(200);
  expect(await json(second)).toMatchObject({ url: firstBody.url });

  // 2. Unknown provider returns 404 with did_you_mean
  const typo = await connectReq(key, { provider: "serpr" });
  expect(typo.status).toBe(404);
  expect(await json(typo)).toEqual({
    error: "not_found",
    did_you_mean: ["serper"],
  });

  // 3. Cross-team repair attempt is rejected with 404
  const accountsRes = await h.get("/v1/accounts", {
    authorization: `Bearer ${key}`,
  });
  expect(accountsRes.status).toBe(200);
  const { accounts } = (await json(accountsRes)) as {
    accounts: readonly { id: string }[];
  };
  const connId = accounts[0]?.id;
  expect(connId).toBeDefined();
  const otherOwner = await h0.person();
  const otherTeamId = await startTeam(h0, otherOwner);
  const { key: otherKey } = await makeKey(h0, otherTeamId, otherOwner);
  const crossTeam = await connectReq(otherKey, {
    provider: "serper",
    repairs: connId,
  });
  expect(crossTeam.status).toBe(404);
  expect(await json(crossTeam)).toEqual({ error: "not_found" });
});

test("GET /v1/calls filters by state, capability, and provider and binds cursors to filter scope", async () => {
  const { h, key, call } = await setup({ shipped: true });
  const list = (qs: string) =>
    h.get(`/v1/calls${qs}`, { authorization: `Bearer ${key}` });

  // 1. Create a mix of calls: 2 succeeded capability calls, 1 failed input call, 1 succeeded native call
  expect(
    (
      await call({
        capability: "google.serp.organic",
        input: { query: "one" },
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await call({
        capability: "google.serp.organic",
        input: { query: "two" },
      })
    ).status,
  ).toBe(200);
  expect(
    (await call({ capability: "google.serp.organic", input: {} })).status,
  ).toBe(422);
  expect((await call(search())).status).toBe(200);

  // Filter by state=failed -> only the 422 call
  const failed = (await json(await list("?state=failed"))) as {
    calls: readonly { state: string }[];
  };
  expect(failed.calls).toHaveLength(1);
  expect(failed.calls[0]?.state).toBe("failed");

  // Filter by capability=google.serp.organic&state=succeeded with limit=1 -> paginates 2 items
  const capPage1 = (await json(
    await list("?capability=google.serp.organic&state=succeeded&limit=1"),
  )) as { calls: readonly { call_id: string }[]; next: string | null };
  expect(capPage1.calls).toHaveLength(1);
  expect(capPage1.next).toBeTruthy();

  const capPage2 = (await json(
    await list(
      `?capability=google.serp.organic&state=succeeded&limit=1&cursor=${encodeURIComponent(capPage1.next ?? "")}`,
    ),
  )) as { calls: readonly { call_id: string }[]; next: string | null };
  expect(capPage2.calls).toHaveLength(1);
  expect(capPage2.calls[0]?.call_id).not.toBe(capPage1.calls[0]?.call_id);
  expect(capPage2.next).toBeNull();

  // Cursor signed for one filter scope is rejected on a different filter scope (422)
  const crossFilter = await list(
    `?state=failed&cursor=${encodeURIComponent(capPage1.next ?? "")}`,
  );
  expect(crossFilter.status).toBe(422);

  // Filter by provider=serper -> 3 attempted calls (the 422 failed before any attempt)
  const byProvider = (await json(await list("?provider=serper"))) as {
    calls: readonly unknown[];
  };
  expect(byProvider.calls).toHaveLength(3);
});

test("team activity groups successes and failures in the last seven days without another team's calls", async () => {
  let now = Date.now();
  const { h, owner, teamId, call, given } = await setup({
    server: { now: () => now },
  });
  await call(search());
  now += 1;
  await call(search());
  now += 7 * 86_400_000 - 1;
  given.answer = () => new Response(null, { status: 500 });
  await call(search());
  const other = await setup({ server: { now: () => now } });
  await other.call(search());
  const path = `/v1/teams/${teamId}/activity`;
  expect((await h.get(path, { cookie: other.owner.cookie })).status).toBe(404);
  expect(await json(await h.get(path, { cookie: owner.cookie }))).toMatchObject(
    {
      total: 2,
      succeeded: 1,
      operations: [
        { provider: "serper", count: 2, failed: 1, charged_usd: "0" },
      ],
    },
  );
});

test("Postgres limits activity after grouping and counts even the operations outside the six most recent", async () => {
  let now = Date.now();
  const { h, owner, teamId, call } = await setup({
    server: { now: () => now },
  });
  await call(search());
  const names = Array.from({ length: 6 }, (_, i) => `unknown.item${i}`);
  for (const capability of names) {
    now += 1000;
    await call({ capability, input: {} });
  }
  now += 1000;
  await call(search());
  const result = await json<{
    total: number;
    succeeded: number;
    operations: { operation: string; count: number }[];
  }>(await h.get(`/v1/teams/${teamId}/activity`, { cookie: owner.cookie }));
  expect(result).toMatchObject({ total: 8, succeeded: 2 });
  expect(result.operations[0]).toMatchObject({ name: "search", count: 2 });
  expect(result.operations.slice(1).map((one) => one.operation)).toEqual(
    names.slice(1).reverse(),
  );
});
