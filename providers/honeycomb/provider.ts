import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Honeycomb: a team's Honeycomb datasets, columns, queries and their results, triggers, SLOs and burn alerts, boards, markers and calculated fields, through Honeycomb's API with a configuration key that a member makes and pastes. A key reaches one environment, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Honeycomb with a credential.
// Honeycomb answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a key without the permission, which is not the connection's to mend. An account in the EU lives on its own host, and a key reaches only its own.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const honeycomb: ProviderDefinition = {
  name: "honeycomb",
  meta: {
    title: "Honeycomb",
    topics: ["monitoring"],
    kind: "app",
    logo,
    summary:
      "A team's Honeycomb environment: datasets, queries and results, triggers, SLOs and burn alerts, boards, markers and columns.",
    homepage: "https://www.honeycomb.io",
    documentation: "https://docs.honeycomb.io/api",
    ask: [
      {
        say: "Run a query on the api dataset: p95 duration by endpoint over the last two hours.",
        operation: "create-query-result",
      },
      {
        say: "Which SLOs are burning their budget right now?",
        operation: "list-slos",
      },
      {
        say: "Add a deploy marker to the api dataset.",
        operation: "create-marker",
      },
    ],
    limits: [
      "It cannot make, list or read API keys, or the secrets of a notification recipient (webhook secrets), so recipients are removed but not made.",
      "A key reaches one environment and region; select US (`api.honeycomb.io`) or EU (`api.eu1.honeycomb.io`) to match your account.",
      "A query is made with one call (create-query) and run with another (create-query-result).",
    ],
    keySource: {
      url: "https://ui.honeycomb.io/account",
      steps: [
        "Open Environments, choose the environment, then API Keys.",
        "Create a configuration key with only the permissions the Agent needs.",
        "Select your region (US or EU) and save the key here; Honeycomb shows it once.",
      ],
    },
  },
  hosts: ["https://api.honeycomb.io", "https://api.eu1.honeycomb.io"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Region",
        options: [
          { value: "api.honeycomb.io", label: "US (api.honeycomb.io)" },
          { value: "api.eu1.honeycomb.io", label: "EU (api.eu1.honeycomb.io)" },
        ],
      },
      { name: "key", label: "Configuration API key" },
    ],
    inject: [
      { in: "host", value: "{region}", mode: "replace" },
      { in: "header", name: "X-Honeycomb-Team", value: "{key}" },
    ],
  },
  failure,
  operations: operationsOf(generated),
};
