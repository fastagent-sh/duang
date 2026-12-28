import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Turso: a team's Turso databases: databases and their configuration, usage and stats, groups and their locations, instances, organizations, members and invites, plans and invoices, and the audit log, through Turso's Platform API with a platform API token that a member makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Turso with a credential.
// Turso answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's role may not do, which is not the connection's to mend. Most operations take the organization's slug, which list-organizations gives.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const turso: ProviderDefinition = {
  name: "turso",
  meta: {
    title: "Turso",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Turso: databases and their configuration, usage, groups and locations, organization members, invites, plans and audit logs.",
    homepage: "https://turso.tech",
    documentation: "https://docs.turso.tech/api-reference/introduction",
    ask: [
      {
        say: "Which Turso databases does the organization have, and in which groups?",
        operation: "list-databases",
      },
      {
        say: "Create a database named staging in the default group.",
        operation: "create-database",
      },
      {
        say: "Who changed the organization's databases this week? Read the audit log.",
        operation: "list-organization-audit-logs",
      },
    ],
    limits: [
      "It cannot make, read or invalidate database auth tokens, or make API tokens, so it manages databases but cannot open a connection to one.",
      "It cannot run SQL: queries go to the database's own address, which takes a database token.",
      "It reaches only the organizations the token's owner belongs to.",
    ],
    keySource: {
      url: "https://app.turso.tech",
      steps: [
        "Open Settings, then API Tokens, and create a token.",
        "Name it for what it is for.",
        "Copy the token; Turso shows it once.",
      ],
    },
  },
  hosts: ["https://api.turso.tech"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
