import { at, type ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Xero: a team's Xero organisation books: invoices and credit notes, contacts, payments and bank transactions, accounts, items, journals, tax rates, tracking categories, reports (profit and loss, balance sheet, aged receivables), budgets and organisation settings, through Xero's Accounting API with the member's OAuth authorization. It acts as the member who authorized it, in the organisation that member chose, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Xero with a credential.
// Xero answers 401 for a token it does not honor, which the engine reads as a refused credential by default, and 403 for a scope or an organisation the authorization does not cover (AuthenticationUnsuccessful for another tenant), which is not the connection's to mend. Every operation takes the organisation's `xero-tenant-id`. The deployer registers the app (OAUTH_XERO_CLIENT_ID and OAUTH_XERO_CLIENT_SECRET).

export const xero: ProviderDefinition = {
  name: "xero",
  meta: {
    title: "Xero",
    topics: ["payments"],
    kind: "app",
    logo,
    summary:
      "A team's Xero books: invoices, contacts, payments, bank transactions, accounts, journals, tax rates, reports and organisation settings.",
    homepage: "https://www.xero.com",
    documentation:
      "https://developer.xero.com/documentation/api/accounting/overview",
    ask: [
      {
        say: "Which invoices are overdue, and what is the total owed?",
        operation: "get-invoices",
      },
      {
        say: "Create a draft invoice for Acme for 2 days of consulting.",
        operation: "update-or-create-invoices",
      },
      {
        say: "Show the profit and loss for last quarter.",
        operation: "get-report-profit-and-loss",
      },
    ],
    limits: [
      "Invoices, payments and bank transactions change the team's books, and a posted one is voided, not erased.",
      "Every operation takes the xero-tenant-id of the organisation: the authorization lists the organisations it reaches at https://api.xero.com/connections, which this provider does not call.",
      "It cannot upload attachments, which take a binary body, or read the app's tokens.",
    ],
  },
  hosts: ["https://api.xero.com/api.xro/2.0"],
  headers: { Accept: "application/json" },
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  auth: {
    oauth: {
      app: "xero",
      authorizeUrl: "https://login.xero.com/identity/connect/authorize",
      tokenUrl: "https://identity.xero.com/connect/token",
      scopes: [
        "openid",
        "email",
        "offline_access",
        "accounting.transactions",
        "accounting.contacts",
        "accounting.settings",
        "accounting.reports.read",
        "accounting.journals.read",
      ],
      clientAuth: "basic",
      account: {
        subject: (account) => at(account, "xero_userid"),
        label: (account) => at(account, "email"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: operationsOf(generated),
};
