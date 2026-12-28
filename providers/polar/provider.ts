import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Polar: a team's Polar organization: products and prices, customers, orders and subscriptions, refunds, checkouts and checkout links, discounts, benefits, custom fields, meters and usage events, and revenue metrics, through Polar's API with an organization access token that an owner makes and pastes. It is the team's own organization, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Polar with a credential.
// Polar answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for a token without the scope, which is not the connection's to mend. A list names its pages in `pagination.max_page`, with `page` as the query.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const max = at(response.body, "pagination", "max_page");
    const page = typeof input.query.page === "number" ? input.query.page : 1;
    return typeof max === "number" && page < max
      ? { query: { ...input.query, page: page + 1 } }
      : null;
  },
};

export const polar: ProviderDefinition = {
  name: "polar",
  meta: {
    title: "Polar",
    topics: ["payments"],
    kind: "app",
    logo,
    summary:
      "A team's Polar: products, customers, orders, subscriptions, refunds, checkouts, discounts, benefits, meters and revenue metrics.",
    homepage: "https://polar.sh",
    documentation: "https://docs.polar.sh/api-reference",
    ask: [
      {
        say: "How many active subscriptions do we have, and what is the revenue this month?",
        operation: "metrics-get",
      },
      {
        say: "Cancel the subscription of the customer with the email ana@example.com.",
        operation: "subscriptions-revoke",
      },
      { say: "Refund order 8f2 in full.", operation: "refunds-create" },
    ],
    limits: [
      "It cannot make or read access tokens, webhook secrets, OAuth clients or license keys.",
      "It does not reach the customer portal, which a customer's own session uses.",
      "Refunds and cancellations move real money and reach real customers.",
      "Select Production (`api.polar.sh`) or Sandbox (`sandbox-api.polar.sh`) to match your access token.",
    ],
    keySource: {
      url: "https://polar.sh/dashboard",
      steps: [
        "Open the organization's Settings, then Developers, and create a new access token (in Production or Sandbox).",
        "Choose only the scopes the Agent needs.",
        "Select Production or Sandbox and save the token here; Polar shows it once.",
      ],
    },
  },
  hosts: ["https://api.polar.sh", "https://sandbox-api.polar.sh"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "environment",
        label: "Environment",
        options: [
          { value: "api.polar.sh", label: "Production (api.polar.sh)" },
          {
            value: "sandbox-api.polar.sh",
            label: "Sandbox (sandbox-api.polar.sh)",
          },
        ],
      },
      {
        name: "key",
        label: "Organization access token",
        placeholder: "polar_oat_...",
      },
    ],
    inject: [
      { in: "host", value: "{environment}", mode: "replace" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations: paged(generated, "page", PAGES),
};
