import type { CallResult as ApiCallResult } from "@duang-ai/api";
import { CallIdSchema } from "@duang-ai/engine/ids";
import { MicroUsdSchema, ZERO_MICRO_USD } from "@duang-ai/engine/money";
import { Schema } from "effect";
import { describe, expect, test } from "vitest";
import { callResponse } from "../src/calls/api-response";
import { Call } from "../src/calls/call";
import { RETENTION_MS } from "../src/calls/call-snapshot";
import { callError } from "../src/calls/error";
import { fingerprintOf, replayOf } from "../src/calls/idempotency";
import { serializeCall } from "../src/calls/serialize";
import {
  AT,
  contractCase,
  contractCases,
  received,
  success,
} from "./support/call-contract";
import { validateContract } from "./support/call-schema";

// This is a consumer of generated types: losing the discriminator must fail type-checking.
function recoveryOf(result: ApiCallResult): string {
  switch (result.state) {
    case "failed":
      return result.error.recovery;
    case "needs_user_action":
      return result.user_action.kind;
    case "pending":
      return String(result.poll_after_s);
    case "succeeded":
      return result.served_by.provider;
    case "no_result":
      return result.served_by.provider;
  }
}

describe("L1 contract across the domain and the HTTP boundary", () => {
  for (const scenario of contractCases) {
    test(scenario.name, async () => {
      const result = scenario.result();
      const body = serializeCall(result);
      expect(validateContract("CallResult", body)).toMatchObject({
        valid: true,
      });
      expect(typeof recoveryOf(body)).toBe("string");
      for (const endpoint of ["submit", "get"] as const) {
        if (endpoint === "submit" && scenario.submitStatus === 0) continue;
        const response = callResponse(result, {
          endpoint,
          problemBaseUrl: "https://api.example.test/errors",
        });
        const expectedStatus = endpoint === "get" ? 200 : scenario.submitStatus;
        expect(response.status).toBe(expectedStatus);
        expect(
          validateContract(
            expectedStatus >= 400 ? "CallProblem" : "CallResult",
            await response.json(),
          ),
        ).toMatchObject({ valid: true });
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      }
    });
  }
});

test("only envelope names and micro-dollar amounts are converted", () => {
  const raw = contractCase("byok-operation").result();
  const serialized = serializeCall(raw);
  expect(serialized).toMatchObject({
    state: "succeeded",
    operation: "hunter/email-finder",
    cost: { charged_usd: "0" },
    next_page: {
      method: "GET",
      url: "https://api.hunter.io/v2/email-finder?domain=example.test&offset=10",
    },
    served_by: {
      credential: "connection",
      connection: "conn-a",
      account: "ops@example.test",
    },
    data: {
      firstName: "Alex",
      costUsd: 0.1,
      nested_value: { keepThisKey: true },
    },
  });
  expect(serialized.cost).not.toHaveProperty("balance_usd");
  expect(serialized).not.toHaveProperty("callId");
  expect(serialized).not.toHaveProperty("target");
  expect(
    serializeCall(contractCase("capability-waterfall").result()),
  ).toMatchObject({
    cost: { charged_usd: "0.0189", balance_usd: "1.24311" },
    attempts: [{ charged_usd: "0.01" }, { charged_usd: "0.0089" }],
  });
});

test("supplier failure is a native response, not duang Problem Details", async () => {
  const response = callResponse(contractCase("native-upstream-404").result(), {
    endpoint: "submit",
    problemBaseUrl: "https://api.example.test/errors",
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toMatch(/^application\/json/);
  expect(await response.json()).toMatchObject({
    state: "succeeded",
    http: { status: 404 },
    data: { errorCode: "not_found" },
  });
});

test("polling and retry use standard headers without changing receipt facts", () => {
  const pending = callResponse(contractCase("pending").result(), {
    endpoint: "submit",
    problemBaseUrl: "https://api.example.test/errors",
  });
  expect(pending.headers.get("location")).toBe("/v1/calls/call_contract");
  expect(pending.headers.get("retry-after")).toBe("1");
  const limited = callResponse(contractCase("rate-limited").result(), {
    endpoint: "submit",
    problemBaseUrl: "https://api.example.test/errors",
  });
  expect(limited.headers.get("retry-after")).toBe("3");
  expect(limited.headers.get("content-type")).toBe("application/problem+json");
});

test("ended partial calls expose previous charges and remain ended after user action", () => {
  expect(serializeCall(contractCase("partial-top-up").result())).toMatchObject({
    state: "needs_user_action",
    cost: { charged_usd: "0.01", balance_usd: "0" },
    attempts: [{ provider: "hunter", state: "no_result", charged_usd: "0.01" }],
  });
  expect(serializeCall(contractCase("partial-failure").result())).toMatchObject(
    {
      state: "failed",
      cost: { charged_usd: "0.01" },
      error: { charged: true },
    },
  );
  const failed = received()
    .finish({ kind: "failed", error: callError("provider_rejected") }, AT + 1)
    .result(AT + 2);
  expect(serializeCall(failed)).toMatchObject({ error: { charged: false } });
});

test("retention expiry removes content without rewriting a successful outcome", () => {
  const result = success().result(AT + 1 + RETENTION_MS, {
    content: {
      http: { status: 200, headers: {} },
      data: { privateValue: true },
      nextPage: { method: "GET", url: "https://api.hunter.io/v2/next" },
    },
  });
  expect(serializeCall(result)).toMatchObject({
    state: "succeeded",
    result_expired: true,
  });
  expect(serializeCall(result)).not.toHaveProperty("data");
  expect(serializeCall(result)).not.toHaveProperty("next_page");
});

test("input failures bind the same key until expiry; corrected inputs need a new key", async () => {
  const asked = {
    method: "GET",
    url: "https://api.hunter.io/v2/email-finder",
  };
  const fingerprint = await fingerprintOf({ request: asked });
  const call = Call.receive(
    {
      id: Schema.decodeSync(CallIdSchema)("call_idempotent"),
      teamId: "team-a",
      keyId: "key-a",
      surface: "api",
      target: { kind: "request", ...asked, operation: "hunter/email-finder" },
      maxCost: Schema.decodeSync(MicroUsdSchema)(1_000_000),
      idempotency: { key: "same-key", fingerprint },
    },
    AT,
  ).finish({ kind: "failed", error: callError("invalid_input") }, AT + 1);
  expect(
    replayOf(call, { key: "same-key", fingerprint }, AT + 2),
  ).toMatchObject({ kind: "replay" });
  const changed = await fingerprintOf({
    request: { ...asked, url: `${asked.url}?domain=example.test` },
  });
  expect(
    replayOf(call, { key: "same-key", fingerprint: changed }, AT + 2),
  ).toEqual({ kind: "mismatch" });
  expect(
    replayOf(call, { key: "same-key", fingerprint: changed }, AT + 86_400_000),
  ).toEqual({ kind: "new" });
});

test("only an attempt made with the team's own connection tells what the provider charged", () => {
  const charge = { amount: "1", unit: "credits" };
  const told = (credential: { kind: "duang" } | { kind: "anonymous" }) =>
    received()
      .beginAttempt(
        {
          provider: "hunter",
          operation: "hunter/email-finder",
          credential,
          hold: ZERO_MICRO_USD,
        },
        AT,
      )
      .endAttempt(
        {
          outcome: { kind: "succeeded" },
          providerCharge: charge,
        },
        AT + 1,
      );
  // What a deployment's own account was charged is never the team's to see.
  expect(() => told({ kind: "duang" })).toThrow("team's own connection");
  expect(() => told({ kind: "anonymous" })).toThrow("team's own connection");
  const byTeam = received()
    .beginAttempt(
      {
        provider: "hunter",
        operation: "hunter/email-finder",
        credential: { kind: "connection", connectionId: "conn-a" },
        hold: ZERO_MICRO_USD,
      },
      AT,
    )
    .endAttempt(
      {
        outcome: { kind: "succeeded" },
        providerCharge: charge,
      },
      AT + 1,
    )
    .finish({ kind: "succeeded" }, AT + 1);
  expect(serializeCall(byTeam.result(AT + 2)).cost).toEqual({
    charged_usd: "0",
    provider_charges: [{ provider: "hunter", ...charge }],
  });
  expect(() =>
    received()
      .beginAttempt(
        {
          provider: "hunter",
          credential: { kind: "connection", connectionId: "conn-a" },
          hold: ZERO_MICRO_USD,
        },
        AT,
      )
      .endAttempt(
        {
          outcome: { kind: "succeeded" },
          providerCharge: { amount: "1.50", unit: "credits" },
        },
        AT + 1,
      ),
  ).toThrow("Invalid provider charge");
});

test("the domain rejects a next page of a request that is no operation's, and provider output masquerading as capability output", () => {
  expect(() =>
    success().result(AT + 2, {
      content: {
        http: { status: 200, headers: {} },
        output: { email: "alex@example.test" },
      },
    }),
  ).toThrow("cannot contain normalized output");
  const native = received({
    kind: "request",
    method: "GET",
    url: "https://api.hunter.io/v2/email-finder",
  })
    .beginAttempt(
      {
        provider: "hunter",
        credential: { kind: "anonymous" },
        hold: ZERO_MICRO_USD,
      },
      AT,
    )
    .endAttempt(
      {
        outcome: {
          kind: "received",
          status: 200,
          billing: { kind: "succeeded" },
        },
      },
      AT + 1,
    )
    .finish({ kind: "succeeded" }, AT + 1);
  expect(() =>
    native.result(AT + 2, {
      content: {
        http: { status: 200, headers: {} },
        data: {},
        nextPage: { method: "GET", url: "https://api.hunter.io/v2/x" },
      },
    }),
  ).toThrow("Only a request to an operation has a next page");
});

test("state payloads cannot silently become optional or acquire other states' fields", () => {
  const succeeded = serializeCall(contractCase("byok-operation").result());
  const failed = serializeCall(contractCase("invalid-input").result());
  const pending = serializeCall(contractCase("pending").result());
  const invalid = [
    { ...succeeded, state: "completed" },
    { ...succeeded, cost: { charged_usd: 0.1 } },
    { ...succeeded, cost: { charged_usd: "0.1234567" } },
    {
      ...succeeded,
      request: {
        method: "GET",
        url: "https://api.hunter.io/v2/email-finder?secret=leaked",
      },
    },
    { ...succeeded, request: undefined },
    { ...succeeded, http: undefined },
    { ...succeeded, result_expired: true },
    { ...failed, error: { code: "invalid_input" } },
    { ...failed, output: {} },
    { ...pending, cost: { charged_usd: "0" } },
  ];
  for (const value of invalid)
    expect(
      validateContract("CallResult", JSON.parse(JSON.stringify(value))).valid,
    ).toBe(false);

  for (const badRequest of [
    { capability: "invalid", input: {} },
    {
      request: {
        method: "POST",
        url: "https://api.example.test/v1/x",
        body: { a: 1 },
        body_base64: "YQ==",
      },
    },
  ])
    expect(validateContract("CallRequest", badRequest).valid).toBe(false);

  expect(
    validateContract("ProblemDetails", {
      type: "https://duang.example/problems/invalid_input",
      title: "Invalid input",
      status: 422,
      detail: "bad",
      extension_field: "allowed-by-rfc-9457",
    }).valid,
  ).toBe(true);
});
