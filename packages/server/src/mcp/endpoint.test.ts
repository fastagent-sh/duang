import apiContract from "@duang-ai/api/openapi";
import { expect, test } from "vitest";
import { answerOf, createMcpEndpoint } from "./endpoint";
import { tools } from "./tools";

const answer = (body: unknown, status: number) =>
  answerOf(
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
    }),
  );

test("what the API answers is the result, omitting duplicate structuredContent on errors", async () => {
  const body = { state: "succeeded", call_id: "call_1" };
  expect(await answer(body, 200)).toEqual({
    content: [{ type: "text", text: JSON.stringify(body) }],
    structuredContent: body,
  });
  const err = {
    state: "failed",
    call_id: "call_2",
    error: { code: "invalid_input" },
  };
  expect(await answer(err, 422)).toEqual({
    content: [{ type: "text", text: JSON.stringify(err) }],
    isError: true,
  });
});

test("a result is an error when the call failed or the request was refused, and not when it is waiting or needs a person", async () => {
  for (const [body, status, isError] of [
    [{ state: "succeeded" }, 200, false],
    [{ state: "no_result" }, 200, false],
    [{ state: "pending" }, 202, false],
    [{ state: "needs_user_action" }, 403, false],
    [{ state: "needs_user_action" }, 200, false],
    [{ state: "failed" }, 503, true],
    [{ state: "failed" }, 200, true],
    [{ error: "not_found" }, 404, true],
    [{ type: "x", title: "Invalid", status: 422 }, 422, true],
  ] as const)
    expect(
      (await answer(body, status)).isError === true,
      `${JSON.stringify(body)} ${status}`,
    ).toBe(isError);
});

test("an answer that is not a JSON object is given as the text it was, never as structure, and is an error when it was a failure", async () => {
  for (const [text, status] of [
    ["Bad gateway", 502],
    ["[1, 2]", 200],
    ["", 200],
  ] as const) {
    const result = await answer(text, status);
    expect(result.structuredContent, text).toBeUndefined();
    expect(result.content, text).toEqual([{ type: "text", text }]);
    expect(result.isError === true, text).toBe(status >= 400);
  }
});

const FUNDING_LINK = "https://console.example.test/teams/t_1/billing";

/** A client's `call` through the endpoint, to which the API answers that the team has to add funds. */
function endpointWhere(
  kind: "top_up" | "connect_account",
  withheld: string | undefined,
) {
  return createMcpEndpoint({
    name: "duang",
    version: "1.0.0",
    tools: tools(apiContract),
    forward: async () =>
      Response.json(
        {
          state: "needs_user_action",
          call_id: "call_1",
          user_action: {
            kind,
            url: FUNDING_LINK,
            ...(kind === "connect_account" ? { provider: "serper" } : {}),
          },
        },
        { status: 402 },
      ),
    authenticate: async () => ({ id: "key_1" }),
    withinLimit: async () => true,
    withholdLink: (_request, action) => action.kind === withheld,
    secret: "a-secret-of-at-least-thirty-two-characters",
    origins: [],
    authorization: {
      resourceMetadataUrl: "https://api.example.test/.well-known/x",
      scopes: [],
    },
  });
}

async function callThatNeeds(
  kind: "top_up" | "connect_account",
  withheld: string | undefined,
) {
  const endpoint = endpointWhere(kind, withheld);
  const response = await endpoint.fetch(
    new Request("https://api.example.test/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer key",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "call",
          arguments: { capability: "people.email.find", input: {} },
        },
      }),
    }),
  );
  return (await response.json()) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
}

test("a deployment that withholds the link to add funds tells a client only that the balance is not enough", async () => {
  const { result } = await callThatNeeds("top_up", "top_up");
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result)).not.toContain(FUNDING_LINK);
  expect(result.content[0]?.text).toBe(
    "The team's balance is not enough for this call.",
  );
});

test("a link is given unless the deployment withholds that kind of link, and another kind is given even then", async () => {
  for (const [kind, withheld] of [
    ["top_up", undefined],
    ["connect_account", "top_up"],
  ] as const) {
    const { result } = await callThatNeeds(kind, withheld);
    expect(JSON.stringify(result), `${kind} ${withheld}`).toContain(
      FUNDING_LINK,
    );
  }
});

test("a withheld link to connect an account says which provider the call needs", async () => {
  const { result } = await callThatNeeds("connect_account", "connect_account");
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result)).not.toContain(FUNDING_LINK);
  expect(result.content[0]?.text).toBe(
    "The team has not connected serper, which this call needs.",
  );
});

test("every tool tells a client whether it only reads, whether it may delete, and whether it reaches outside", async () => {
  const response = await endpointWhere("top_up", undefined).fetch(
    new Request("https://api.example.test/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer key",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
  );
  const { result } = (await response.json()) as {
    result: { tools: { name: string; annotations: Record<string, unknown> }[] };
  };
  expect(result.tools.length).toBeGreaterThan(0);
  for (const tool of result.tools)
    for (const hint of ["readOnlyHint", "destructiveHint", "openWorldHint"])
      expect(typeof tool.annotations[hint], `${tool.name} ${hint}`).toBe(
        "boolean",
      );
});

test("call with dry_run forwards to /v1/calls/dry-run without dry_run in body or elicitation", async () => {
  const forwarded: { method: string; path: string; body: unknown }[] = [];
  const endpoint = createMcpEndpoint({
    name: "duang",
    version: "1.0.0",
    tools: tools(apiContract),
    forward: async (req) => {
      forwarded.push({
        method: req.method,
        path: new URL(req.url).pathname,
        body: await req.json(),
      });
      return Response.json({
        kind: "capability",
        capability: "web.search",
        provider: "serper",
        operation: "google.serper.dev/search",
        method: "POST",
        effect: "read",
        access: "deployment_account",
        estimated_max_cost_usd: "0.0015",
      });
    },
    authenticate: async () => ({ id: "key_1" }),
    withinLimit: async () => true,
    secret: "a-secret-of-at-least-thirty-two-characters",
    origins: [],
    authorization: {
      resourceMetadataUrl: "https://api.example.test/.well-known/x",
      scopes: [],
    },
  });

  const response = await endpoint.fetch(
    new Request("https://api.example.test/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer key",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "call",
          arguments: {
            capability: "web.search",
            input: { query: "duang" },
            dry_run: true,
          },
        },
      }),
    }),
  );
  const { result } = (await response.json()) as {
    result: {
      isError?: boolean;
      structuredContent?: { estimated_max_cost_usd?: string };
    };
  };
  expect(result.isError).toBeUndefined();
  expect(result.structuredContent?.estimated_max_cost_usd).toBe("0.0015");
  expect(forwarded).toEqual([
    {
      method: "POST",
      path: "/v1/calls/dry-run",
      body: { capability: "web.search", input: { query: "duang" } },
    },
  ]);
});

test("withholdLink blocks connect_account before forwarding and never leaks a connect URL", async () => {
  let forwarded = 0;
  const endpoint = createMcpEndpoint({
    name: "duang",
    version: "1.0.0",
    tools: tools(apiContract),
    forward: async () => {
      forwarded++;
      return Response.json({
        url: "https://duang.ai/connect/leaked",
        expires_at: "2026-12-06T05:40:00Z",
      });
    },
    authenticate: async () => ({ id: "key_1" }),
    withinLimit: async () => true,
    withholdLink: (_req, action) => action.kind === "connect_account",
    secret: "a-secret-of-at-least-thirty-two-characters",
    origins: [],
    authorization: {
      resourceMetadataUrl: "https://api.example.test/.well-known/x",
      scopes: [],
    },
  });

  const response = await endpoint.fetch(
    new Request("https://api.example.test/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer key",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "connect_account",
          arguments: { provider: "serper" },
        },
      }),
    }),
  );
  const { result } = (await response.json()) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  expect(forwarded).toBe(0);
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result)).not.toContain("duang.ai/connect/leaked");
  expect(result.content[0]?.text).toBe(
    "The team has not connected serper, which this call needs.",
  );
});
