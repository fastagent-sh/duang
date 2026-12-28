import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Mercury: a company's Mercury bank account: accounts and their statements, transactions, internal transfers, requests to send money and their approvals, recipients, cards, budgets, invoices and customers, reimbursements, treasury, categories and receipts, through Mercury's API with an API token that an admin makes and pastes. It moves the company's real money, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Mercury with a credential.
// Mercury answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's access level or the IP allowlist does not allow, which is not the connection's to mend. A token has a level (read only, read and write, or custom) and may be limited to the addresses the team lists in Mercury. The names are those of the reference pages.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const mercury: ProviderDefinition = {
  name: "mercury",
  meta: {
    title: "Mercury",
    topics: ["payments"],
    kind: "app",
    logo,
    summary:
      "A company's Mercury bank: accounts, statements, transactions, transfers, recipients, cards, budgets, invoices and reimbursements.",
    homepage: "https://mercury.com",
    documentation: "https://docs.mercury.com/reference/welcome-to-mercury-api",
    ask: [
      {
        say: "What is the balance of each account?",
        operation: "get-accounts",
      },
      {
        say: "Pay the 4,200 USD invoice from Acme out of the operating account.",
        operation: "create-transaction",
      },
      {
        say: "Which transactions this month have no receipt?",
        operation: "list-transactions",
      },
    ],
    limits: [
      "A payment or a transfer moves real money, and a settled one cannot be undone; an amount over the account's approval limit waits for approval.",
      "A card created or a recipient added is real, and the account's admins are told.",
      "It cannot make or read API tokens or webhook secrets, or upload a file as a body.",
    ],
    keySource: {
      url: "https://app.mercury.com/settings/tokens",
      steps: [
        "Open Settings, then API Tokens, as an admin.",
        "Create a token at the lowest level that works, and list the addresses it may be used from.",
        "Copy the token; Mercury shows it once.",
      ],
    },
  },
  hosts: ["https://api.mercury.com/api/v1"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
