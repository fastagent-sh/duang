import { at, type ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Ramp: a team's Ramp spend management: transactions and statements, cards (suspend, limits), users and departments, reimbursements, bills and vendors, spend programs and limits, receipts, accounting connections and custom fields, and approvals, through Ramp's Developer API with the admin's OAuth authorization. It acts as the app the admin authorized, in the team's business, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Ramp with a credential.
// Ramp answers 401 for a token it does not honor, which the engine reads as a refused credential by default, and 403 for a scope the authorization lacks, which is not the connection's to mend. The deployer registers the app (OAUTH_RAMP_CLIENT_ID and OAUTH_RAMP_CLIENT_SECRET). The document names each operation by its resource, so a list is a get- with -list-with-pagination.

export const ramp: ProviderDefinition = {
  name: "ramp",
  meta: {
    title: "Ramp",
    topics: ["payments"],
    kind: "app",
    logo,
    summary:
      "A team's Ramp: transactions, cards, users, reimbursements, bills, spend programs, receipts, accounting connections and approvals.",
    homepage: "https://ramp.com",
    documentation: "https://docs.ramp.com/developer-api/v1",
    ask: [
      {
        say: "Who is on the team, and which of them have cards?",
        operation: "get-user-list-with-pagination",
      },
      {
        say: "Suspend the card of the employee who left today.",
        operation: "post-card-suspension-resource",
      },
      {
        say: "Which reimbursements are waiting for approval?",
        operation: "get-reimbursement-list-with-pagination",
      },
    ],
    limits: [
      "Suspending a card, changing a limit or paying a bill moves real money.",
      "It cannot make or read a card's number or vault, or tokens.",
      "It reaches only the business and the scopes the authorization was given.",
    ],
  },
  hosts: ["https://api.ramp.com"],
  headers: { Accept: "application/json" },
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  auth: {
    oauth: {
      app: "ramp",
      authorizeUrl: "https://app.ramp.com/v1/authorize",
      tokenUrl: "https://api.ramp.com/developer/v1/token",
      scopes: [
        "business:read",
        "transactions:read",
        "cards:read",
        "cards:write",
        "users:read",
        "users:write",
        "departments:read",
        "reimbursements:read",
        "bills:read",
        "bills:write",
        "limits:read",
        "limits:write",
        "accounting:read",
        "accounting:write",
        "receipts:read",
        "statements:read",
      ],
      clientAuth: "basic",
      account: {
        url: "https://api.ramp.com/developer/v1/business",
        subject: (account) => at(account, "id"),
        label: (account) => at(account, "business_name_legal"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: operationsOf(generated),
};
