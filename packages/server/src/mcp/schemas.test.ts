import { Validator } from "@cfworker/json-schema";
import apiContract from "@duang-ai/api/openapi";
import { expect, test } from "vitest";
import { INSTRUCTIONS, tools } from "./tools";

/** Every reference in a schema. */
function refs(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(refs);
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, item]) =>
    key === "$ref" && typeof item === "string" ? [item] : refs(item),
  );
}

test("every schema a tool gives stands alone and is a schema, so that a client that reads it needs nothing else", () => {
  for (const tool of tools(apiContract))
    for (const [kind, schema] of [
      ["input", tool.inputSchema],
      ["output", tool.outputSchema],
    ] as const) {
      const defs = Object.keys(
        (schema as { $defs?: Record<string, unknown> }).$defs ?? {},
      );
      for (const target of refs(schema)) {
        expect(
          target.startsWith("#/$defs/"),
          `${tool.name} ${kind} ${target}`,
        ).toBe(true);
        expect(defs, `${tool.name} ${kind} ${target}`).toContain(
          target.slice("#/$defs/".length),
        );
      }
      expect(
        () => new Validator(schema as object),
        `${tool.name} ${kind}`,
      ).not.toThrow();
    }
});

test("discover and inspect tool schemas enforce integer limit and identifier patterns", () => {
  const byName = new Map(tools(apiContract).map((tool) => [tool.name, tool]));
  const discover = new Validator(byName.get("discover")?.inputSchema as object);
  expect(discover.validate({ provider: "serper", limit: 10 }).valid).toBe(true);
  expect(discover.validate({ provider: "Binance" }).valid).toBe(true);
  expect(discover.validate({ provider: "serper", limit: "10" }).valid).toBe(
    false,
  );
  expect(discover.validate({ provider: "serper", limit: 0 }).valid).toBe(false);
  expect(discover.validate({ provider: "serper", limit: 201 }).valid).toBe(
    false,
  );
  expect(discover.validate({ provider: "Invalid_Provider" }).valid).toBe(false);

  const inspect = new Validator(byName.get("inspect")?.inputSchema as object);
  expect(inspect.validate({ id: "people.email.find" }).valid).toBe(true);
  expect(inspect.validate({ id: "api.hunter.io/v2/email-finder" }).valid).toBe(
    true,
  );
  expect(
    inspect.validate({ id: "POST api.github.com/repos/{owner}/{repo}/issues" })
      .valid,
  ).toBe(true);
  expect(inspect.validate({ id: "not-a-valid-id" }).valid).toBe(false);

  const connect = new Validator(
    byName.get("connect_account")?.inputSchema as object,
  );
  expect(connect.validate({ provider: "Linear" }).valid).toBe(true);
  expect(connect.validate({ provider: "Invalid_Provider" }).valid).toBe(false);

  // call.request must stay flat (no $ref / allOf / not) so MCP hosts expose typed request fields.
  const callSchema = byName.get("call")?.inputSchema as {
    properties?: { request?: Record<string, unknown> };
  };
  const reqSchema = callSchema.properties?.request;
  expect(reqSchema?.type).toBe("object");
  expect(reqSchema?.$ref).toBeUndefined();
  expect(reqSchema?.allOf).toBeUndefined();
  expect(Object.keys((reqSchema?.properties as object) ?? {})).toEqual(
    expect.arrayContaining([
      "method",
      "url",
      "query",
      "headers",
      "body",
      "body_base64",
    ]),
  );
});

// Flat output schemas must stay compact (never re-expanding full OpenAPI $defs trees into
// tools/list) while still validating every structured response shape a client can receive.
test("tool output schemas stay flat, compact, and accept every structured response shape", () => {
  const list = tools(apiContract);
  const byName = new Map(list.map((tool) => [tool.name, tool]));

  const payload = JSON.stringify({
    instructions: INSTRUCTIONS,
    tools: list.map(
      ({ name, title, description, inputSchema, outputSchema }) => ({
        name,
        title,
        description,
        inputSchema,
        outputSchema,
      }),
    ),
  });
  expect(payload.length).toBeLessThan(11_000);

  for (const tool of list) {
    expect(
      (tool.outputSchema as { $defs?: unknown }).$defs,
      `${tool.name} outputSchema must stay flat`,
    ).toBeUndefined();
  }

  const discoverOut = new Validator(
    byName.get("discover")?.outputSchema as object,
  );
  for (const sample of [
    {
      topics: [
        {
          topic: "web",
          title: "Web",
          summary: "Search the web.",
          capabilities: [
            { id: "web.search", title: "Search the web", state: "ready" },
          ],
          providers: [
            {
              name: "serper",
              title: "Serper",
              kind: "data",
              state: "deployment",
            },
          ],
        },
      ],
    },
    {
      topics: [
        {
          topic: "web",
          title: "Web",
          summary: "Search the web.",
          capability_count: 10,
          provider_count: 17,
        },
      ],
    },
    {
      topic: "web",
      title: "Web",
      summary: "Search the web.",
      capabilities: [],
      providers: [],
    },
    { provider: { name: "serper" }, operations: [], next: null },
    { error: "not_found" },
  ]) {
    expect(discoverOut.validate(sample).valid).toBe(true);
  }

  const inspectOut = new Validator(
    byName.get("inspect")?.outputSchema as object,
  );
  for (const sample of [
    {
      object: "capability",
      id: "web.search",
      title: "Web search",
      input_schema: {},
      output_schema: {},
      examples: [],
      operations: [],
    },
    {
      object: "operation",
      id: "api.hunter.io/v2/email-finder",
      provider: { name: "hunter" },
      methods: [],
      accounts: [],
    },
    { error: "not_found" },
  ]) {
    expect(inspectOut.validate(sample).valid).toBe(true);
  }

  const callOut = new Validator(byName.get("call")?.outputSchema as object);
  for (const sample of [
    {
      call_id: "call_1",
      state: "succeeded",
      output: { results: [] },
      cost: { charged_usd: "0.0015", balance_usd: "9.99" },
      next_page: null,
    },
    {
      call_id: "call_2",
      state: "needs_user_action",
      user_action: { url: "https://duang.ai/connect/abc" },
      next_step: { message: "Open the link" },
    },
    {
      call_id: "call_3",
      state: "failed",
      provider: "github",
      error: { code: "cost_limit_exceeded", recovery: "fix_input" },
    },
    {
      call_id: "call_4",
      state: "succeeded",
      served_by: { provider: "serper", credential: "duang" },
      output: { results: [] },
      cost: { charged_usd: "0.0015" },
    },
    {
      kind: "capability",
      capability: "web.search",
      provider: "serper",
      operation: "google.serper.dev/search",
      method: "POST",
      effect: "read",
      access: "deployment_account",
      estimated_max_cost_usd: "0.0015",
    },
    { error: "not_found" },
    {
      type: "https://duang.ai/errors/invalid_input",
      title: "Invalid input",
      status: 422,
    },
  ]) {
    expect(callOut.validate(sample).valid).toBe(true);
  }

  const getCallOut = new Validator(
    byName.get("get_call")?.outputSchema as object,
  );
  expect(
    getCallOut.validate({
      call_id: "call_pre_1",
      state: "failed",
      provider: "github",
      error: { code: "invalid_input", recovery: "fix_input" },
    }).valid,
  ).toBe(true);
  expect(
    getCallOut.validate({
      call_id: "call_ok_1",
      state: "succeeded",
      served_by: { provider: "hunter", credential: "duang" },
      output: { email: "a@b.test" },
      cost: { charged_usd: "0.05" },
    }).valid,
  ).toBe(true);
});

test("MCP inspect, discover, and call tools support method filtering, dry_run routing, and case normalization", () => {
  const list = tools(apiContract);
  const inspectTool = list.find((t) => t.name === "inspect");
  const discoverTool = list.find((t) => t.name === "discover");
  const callTool = list.find((t) => t.name === "call");
  if (!inspectTool || !discoverTool || !callTool)
    throw new Error("core MCP tools missing");

  expect(
    inspectTool.request({ id: "GET data-api.binance.vision/api/v3/klines" })
      .query,
  ).toEqual({ id: "data-api.binance.vision/api/v3/klines", method: "GET" });
  expect(
    inspectTool.request({
      id: "api.github.com/repos/{owner}/{repo}/issues",
      method: "post",
    }).query,
  ).toEqual({
    id: "api.github.com/repos/{owner}/{repo}/issues",
    method: "POST",
  });
  expect(
    inspectTool.request({
      id: "https://data-api.binance.vision/api/v3/klines?symbol=BTC#top",
    }).query,
  ).toEqual({ id: "data-api.binance.vision/api/v3/klines" });
  expect(inspectTool.request({ id: "crypto.candles" }).query).toEqual({
    id: "crypto.candles",
  });

  expect(
    discoverTool.request({ provider: "GitHub", group: "Issues" }).query,
  ).toEqual({
    provider: "github",
    group: "Issues",
  });
  expect(discoverTool.request({ topic: "Crypto" }).query).toEqual({
    topic: "crypto",
  });

  expect(
    callTool.request({
      capability: "web.search",
      input: { query: "duang" },
      dry_run: true,
    }),
  ).toEqual({
    method: "POST",
    path: "/v1/calls/dry-run",
    body: { capability: "web.search", input: { query: "duang" } },
  });
  expect(
    callTool.request({
      capability: "web.search",
      input: { query: "duang" },
      dry_run: false,
    }),
  ).toEqual({
    method: "POST",
    path: "/v1/calls",
    body: {
      capability: "web.search",
      input: { query: "duang" },
      include: ["next_step"],
    },
  });

  const connectTool = list.find((t) => t.name === "connect_account");
  if (!connectTool) throw new Error("connect_account tool missing");
  expect(
    connectTool.request({ provider: "Linear", repairs: " conn_1 " }),
  ).toEqual({
    method: "POST",
    path: "/v1/accounts/connect",
    body: { provider: "linear", repairs: "conn_1" },
  });
  const connectOut = new Validator(connectTool.outputSchema as object);
  expect(
    connectOut.validate({
      url: "https://duang.ai/connect/abc",
      expires_at: "2026-12-06T05:40:00Z",
    }).valid,
  ).toBe(true);
});
