import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Paddle: a team's Paddle Billing: customers, addresses and businesses, products and prices, discounts, transactions, subscriptions, adjustments and refunds, reports, revenue metrics, notifications and checkout settings, through Paddle's API with an API key that an owner makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Paddle with a credential.
// Paddle answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for what the key's permissions do not allow, which is not the connection's to mend. A sandbox account is a different account, with its own host and keys.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    if (at(response.body, "meta", "pagination", "has_more") !== true)
      return null;
    const next = at(response.body, "meta", "pagination", "next");
    if (typeof next !== "string") return null;
    const after = new URL(next).searchParams.get("after");
    return after === null ? null : { query: { ...input.query, after } };
  },
};

export const paddle: ProviderDefinition = {
  name: "paddle",
  meta: {
    title: "Paddle",
    topics: ["payments"],
    kind: "app",
    logo,
    summary:
      "A team's Paddle Billing: customers, products and prices, discounts, transactions, subscriptions, adjustments, reports and metrics.",
    homepage: "https://www.paddle.com",
    documentation: "https://developer.paddle.com/api-reference/overview",
    ask: [
      {
        say: "What is our monthly recurring revenue, and how did it change from last month?",
        operation: "get-metrics-monthly-recurring-revenue",
      },
      {
        say: "Cancel subscription sub_01h at the end of the billing period.",
        operation: "cancel-subscription",
      },
      {
        say: "Refund transaction txn_01h in full.",
        operation: "create-adjustment",
      },
    ],
    limits: [
      "Charges, refunds and cancellations move real money and reach real customers.",
      "It cannot make or read API keys, client-side tokens or a notification destination's secret key.",
      "Select Live (`api.paddle.com`) or Sandbox (`sandbox-api.paddle.com`) to match your API key.",
    ],
    keySource: {
      url: "https://vendors.paddle.com/authentication-v2",
      steps: [
        "Open Developer tools, then Authentication, and create an API key (in Live or Sandbox).",
        "Give it only the permissions the Agent needs.",
        "Select Live or Sandbox and save the key here; Paddle shows it once.",
      ],
    },
  },
  hosts: ["https://api.paddle.com", "https://sandbox-api.paddle.com"],
  headers: { Accept: "application/json", "Paddle-Version": "1" },
  auth: {
    fields: [
      {
        name: "environment",
        label: "Environment",
        options: [
          { value: "api.paddle.com", label: "Live (api.paddle.com)" },
          {
            value: "sandbox-api.paddle.com",
            label: "Sandbox (sandbox-api.paddle.com)",
          },
        ],
      },
      { name: "key", label: "API key", placeholder: "pdl_live_..." },
    ],
    inject: [
      { in: "host", value: "{environment}", mode: "replace" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations: paged(generated, "after", PAGES),
};
