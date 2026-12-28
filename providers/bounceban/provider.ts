import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import verifySingleFixture from "./fixtures/verify-single.json" with {
  type: "json",
};
import { logo } from "./logo";

// BounceBan specializes in deep verification of B2B and accept-all (catch-all) mailboxes via
// `GET api.bounceban.com/v1/verify/single` authenticated with `Authorization: {key}`.
// Verified live on 2026-12-08:
// - Returns `status: "success"`, `result: "deliverable" | "undeliverable" | "risky" | "unknown"`,
//   `score` (0-100), `is_accept_all`, `smtp_provider`, and `credits_consumed` (1 on verdict, 0 when
//   unknown).
// - When `result` is `unknown` or `risky`, or `status` is still `verifying`, BounceBan could not
//   produce a definitive valid/invalid verdict -> mapped to `noResult` so capability failover can
//   try the next verifier.
// - HTTP 403 with `credits_remaining: 0` means insufficient credits (`provider_rejected`), not an
//   invalid API key.

const ORIGIN = "https://api.bounceban.com";

const verifySingle: OperationDefinition = {
  name: "verify-single",
  meta: {
    summary: "Verify a single B2B or catch-all email address via BounceBan",
    description:
      "Verifies whether a mailbox can receive mail (`email`, optional `mode`: `regular` or `deepverify`). Specialized in resolving accept-all (catch-all) corporate domains with deliverability score, SMTP provider, and role/disposable flags.",
    notes: [
      "BounceBan charges 1 credit per definitive verification (`credits_consumed`) and 0 credits when the result is `unknown`.",
    ],
  },
  examples: [{ input: { query: { email: "support@stripe.example" } } }],
  effect: "read",
  usage: {
    meters: {
      credits: {
        estimate: () => 1,
        count: ({ response }) => {
          const consumed = at(response.body, "credits_consumed");
          if (typeof consumed === "number" && Number.isFinite(consumed)) {
            return consumed;
          }
          return response.status === 200 &&
            (at(response.body, "result") === "deliverable" ||
              at(response.body, "result") === "undeliverable")
            ? 1
            : 0;
        },
      },
    },
  },
  input: parameters({
    query: {
      email: { type: "string", pattern: "^[^@\\s]+@[^@\\s]+$" },
      mode: { type: "string", enum: ["regular", "deepverify"] },
      disable_url_encode: { type: "boolean" },
    },
    required: ["email"],
  }),
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      email: { type: "string" },
      status: { type: "string" },
      result: { type: "string" },
      score: { type: "number" },
      is_accept_all: { type: "boolean" },
      is_disposable: { type: "boolean" },
      is_role: { type: "boolean" },
      smtp_provider: { type: "string" },
      credits_consumed: { type: "number" },
    },
    required: ["status"],
  },
  noResult: {
    when: ({ response }) => {
      if (response.status !== 200) return false;
      const result = at(response.body, "result");
      return result !== "deliverable" && result !== "undeliverable";
    },
    billed: false,
  },
  request: {
    method: "GET",
    path: "/v1/verify/single",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "people.email.verify",
    input: (asked) => ({
      query: { email: String(asked.email) },
    }),
    output: ({ response }) => ({
      valid: at(response.body, "result") === "deliverable",
    }),
  },
};

export const bounceban: ProviderDefinition = {
  name: "bounceban",
  meta: {
    title: "BounceBan",
    topics: ["gtm"],
    kind: "data",
    logo,
    summary:
      "High-accuracy B2B and catch-all (accept-all) email address verification API.",
    homepage: "https://bounceban.com",
    documentation: "https://bounceban.com/public/doc/api/index.html",
    ask: [
      {
        say: "Verify whether support@stripe.example is deliverable on a catch-all domain.",
        operation: "verify-single",
        sample: sampleOf(verifySingleFixture, [
          "email",
          "result",
          "score",
          "is_accept_all",
          "smtp_provider",
          "status",
        ]),
        reply:
          "BounceBan verified **support@stripe.example** as **deliverable** (score **97**, Google Workspace, `is_accept_all: true`).",
      },
    ],
    keySource: {
      url: "https://bounceban.com/app/api",
      steps: [
        "Sign in to BounceBan and open the API page.",
        "Copy your API key.",
      ],
    },
  },
  hosts: [ORIGIN],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "{key}" }],
  },
  failure: ({ response }) => {
    if (response.status === 429) return "rate_limited";
    if (
      response.status === 402 ||
      (response.status === 403 && at(response.body, "credits_remaining") === 0)
    ) {
      return "provider_rejected";
    }
    return undefined;
  },
  operations: [verifySingle],
};
