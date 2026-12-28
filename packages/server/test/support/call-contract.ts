import { CallIdSchema } from "@duang-ai/engine/ids";
import { MicroUsdSchema, ZERO_MICRO_USD } from "@duang-ai/engine/money";
import { Schema } from "effect";
import { Call } from "../../src/calls/call";
import { RETENTION_MS, TASK_DEADLINE_MS } from "../../src/calls/call-snapshot";
import { callError } from "../../src/calls/error";
import type { CallResult } from "../../src/calls/result";
import type { Target } from "../../src/calls/target";

const usd = Schema.decodeSync(MicroUsdSchema);

export const AT = Date.UTC(2026, 10, 7, 10);
const providerOperation = "hunter/email-finder";

export function received(
  target: Target = {
    kind: "request",
    method: "GET",
    url: "https://api.hunter.io/v2/email-finder",
    operation: providerOperation,
  },
): Call {
  return Call.receive(
    {
      id: Schema.decodeSync(CallIdSchema)("call_contract"),
      teamId: "team-a",
      keyId: "key-a",
      surface: "api",
      target,
      metadata: { session: "contract" },
      maxCost: usd(1_000_000),
    },
    AT,
  );
}

function connectionAttempt(call: Call): Call {
  return call.beginAttempt(
    {
      provider: "hunter",
      operation: providerOperation,
      credential: {
        kind: "connection",
        connectionId: "conn-a",
        account: "ops@example.test",
      },
      hold: ZERO_MICRO_USD,
    },
    AT,
  );
}

export function success(): Call {
  return connectionAttempt(received())
    .endAttempt({ outcome: { kind: "succeeded" } }, AT + 1)
    .finish({ kind: "succeeded" }, AT + 1);
}

function pending(): Call {
  return received()
    .beginAttempt(
      {
        provider: "hunter",
        operation: providerOperation,
        credential: { kind: "duang" },
        hold: usd(20_000),
      },
      AT,
    )
    .endAttempt(
      {
        outcome: {
          kind: "accepted",
          taskId: "supplier-task",
          pollAfter: AT + 1001,
        },
      },
      AT + 1,
    );
}

function routedMiss(): Call {
  return received({ kind: "capability", capability: "people.email.find" })
    .beginAttempt(
      {
        provider: "hunter",
        operation: providerOperation,
        credential: { kind: "duang" },
        hold: usd(10_000),
      },
      AT,
    )
    .endAttempt(
      { outcome: { kind: "no_result", disclosed: true }, charge: usd(10_000) },
      AT + 1,
    );
}

export interface ContractCase {
  readonly name: string;
  readonly submitStatus: number;
  readonly result: () => CallResult;
}

export const contractCases: readonly ContractCase[] = [
  {
    name: "byok-operation",
    submitStatus: 200,
    result: () =>
      success().result(AT + 2, {
        content: {
          data: {
            firstName: "Alex",
            costUsd: 0.1,
            nested_value: { keepThisKey: true },
          },
          http: {
            status: 200,
            headers: { "content-type": "application/json" },
          },
          nextPage: {
            method: "GET",
            url: "https://api.hunter.io/v2/email-finder?domain=example.test&offset=10",
          },
        },
      }),
  },
  {
    name: "capability-waterfall",
    submitStatus: 200,
    result: () =>
      routedMiss()
        .beginAttempt(
          {
            provider: "prospeo",
            operation: "prospeo/email-finder",
            credential: { kind: "duang" },
            hold: usd(8_900),
          },
          AT + 2,
        )
        .endAttempt(
          { outcome: { kind: "succeeded" }, charge: usd(8_900) },
          AT + 3,
        )
        .finish({ kind: "succeeded" }, AT + 3)
        .result(AT + 4, {
          content: {
            output: { email: "alex@example.test" },
            data: { emailAddress: "alex@example.test" },
          },
          balance: usd(1_243_110),
        }),
  },
  {
    name: "billed-no-result",
    submitStatus: 200,
    result: () =>
      routedMiss()
        .finish({ kind: "no_result" }, AT + 1)
        .result(AT + 2),
  },
  {
    name: "partial-top-up",
    submitStatus: 402,
    result: () =>
      routedMiss()
        .finish(
          {
            kind: "needs_user_action",
            action: {
              kind: "top_up",
              url: "https://console.example.test/top-up",
              expiresAt: AT + 60_000,
            },
          },
          AT + 2,
        )
        .result(AT + 3, { balance: ZERO_MICRO_USD }),
  },
  {
    name: "partial-failure",
    submitStatus: 503,
    result: () =>
      routedMiss()
        .beginAttempt(
          {
            provider: "prospeo",
            credential: { kind: "duang" },
            hold: usd(20_000),
          },
          AT + 2,
        )
        .endAttempt(
          {
            outcome: {
              kind: "failed",
              cause: "provider",
              disclosed: false,
              error: callError("provider_unavailable", {
                recovery: "switch_provider",
              }),
            },
            charge: usd(5_000),
          },
          AT + 3,
        )
        .finish(
          { kind: "failed", error: callError("all_providers_failed") },
          AT + 3,
        )
        .result(AT + 4),
  },
  {
    name: "connect-account",
    submitStatus: 403,
    result: () =>
      received()
        .finish(
          {
            kind: "needs_user_action",
            action: {
              kind: "connect_account",
              provider: "hunter",
              connection: "conn-a",
              url: "https://console.example.test/connect",
              expiresAt: AT + 60_000,
            },
          },
          AT + 1,
        )
        .result(AT + 2),
  },
  {
    name: "pending",
    submitStatus: 202,
    result: () => pending().result(AT + 2, { balance: usd(980_000) }),
  },
  {
    name: "native-upstream-404",
    submitStatus: 200,
    result: () =>
      connectionAttempt(
        received({
          kind: "request",
          method: "GET",
          url: "https://api.hunter.io/v2/email-finder",
        }),
      )
        .endAttempt(
          {
            outcome: {
              kind: "received",
              status: 404,
              billing: { kind: "failed", cause: "caller", disclosed: false },
            },
          },
          AT + 1,
        )
        .finish({ kind: "succeeded" }, AT + 1)
        .result(AT + 2, {
          content: {
            http: {
              status: 404,
              headers: {
                "content-type": "application/json",
                link: "</next>; rel=next",
              },
            },
            data: { errorCode: "not_found" },
          },
        }),
  },
  {
    name: "binary-download",
    submitStatus: 200,
    result: () =>
      success().result(AT + 2, {
        content: {
          http: { status: 200, headers: {} },
          download: {
            url: "https://results.example.test/signed",
            expiresAt: AT + RETENTION_MS,
          },
        },
      }),
  },
  {
    name: "truncated-result",
    submitStatus: 200,
    result: () =>
      success().result(AT + 2, {
        content: {
          http: { status: 200, headers: {} },
          data: [{ id: 1 }],
          truncated: {
            returned: 1,
            total: 20,
            downloadUrl: "https://results.example.test/full",
          },
        },
      }),
  },
  {
    name: "expired-content",
    submitStatus: 200,
    result: () =>
      success().result(AT + 1 + RETENTION_MS, {
        content: {
          http: { status: 200, headers: {} },
          data: { noLongerRetained: true },
        },
      }),
  },
  {
    name: "invalid-input",
    submitStatus: 422,
    result: () =>
      received()
        .finish(
          {
            kind: "failed",
            error: callError("invalid_input", {
              fields: [
                {
                  at: "/input/mode",
                  problem: "must be one of",
                  allowedValues: ["a", "b"],
                },
              ],
            }),
          },
          AT + 1,
        )
        .result(AT + 2),
  },
  {
    name: "rate-limited",
    submitStatus: 429,
    result: () =>
      received()
        .finish(
          {
            kind: "failed",
            error: callError("rate_limited", {
              scope: "provider",
              retryAfterS: 2.2,
              providerStatus: 429,
              providerResponse: { retryAfterSeconds: 3 },
            }),
          },
          AT + 1,
        )
        .result(AT + 2),
  },
  {
    name: "outcome-unknown",
    submitStatus: 504,
    result: () =>
      connectionAttempt(received())
        .abandon(AT + 1)
        .result(AT + 2),
  },
  {
    name: "call-expired",
    submitStatus: 0,
    result: () =>
      pending()
        .expire(AT + 1 + TASK_DEADLINE_MS)
        .result(AT + 2 + TASK_DEADLINE_MS),
  },
];

export function contractCase(name: string): ContractCase {
  const scenario = contractCases.find((value) => value.name === name);
  if (!scenario) throw new Error("Unknown contract scenario");
  return scenario;
}
