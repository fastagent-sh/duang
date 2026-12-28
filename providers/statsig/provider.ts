import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Statsig: a team's Statsig project: feature gates, experiments and their results, dynamic configs, layers, metrics and metric sources, segments, autotunes, dashboards, alerts, tags, targeting and the audit log, through the Statsig Console API with a console API key that an admin makes and pastes. A key reaches one project, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Statsig with a credential.
// Statsig answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a key whose type or role does not allow the call, which is not the connection's to mend. The document has no operation ids, so each name is a verb and the path: list-experiments lists, get-experiments reads one, and a PUT ends in -put.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const statsig: ProviderDefinition = {
  name: "statsig",
  meta: {
    title: "Statsig",
    topics: ["analytics"],
    kind: "app",
    logo,
    summary:
      "A team's Statsig project: gates, experiments and results, dynamic configs, layers, metrics, segments, autotunes, dashboards and alerts.",
    homepage: "https://www.statsig.com",
    documentation: "https://docs.statsig.com/console-api/introduction",
    ask: [
      {
        say: "Which experiments are running, and which reached significance?",
        operation: "list-experiments",
      },
      {
        say: "Turn off the new-checkout gate everywhere.",
        operation: "update-gates",
      },
      {
        say: "Who changed gates this week? Read the audit log.",
        operation: "list-audit-logs",
      },
    ],
    limits: [
      "It cannot make or read API keys, client and server SDK keys, or the keys of integrations.",
      "A console key is made for one project, with a role; a read-only key cannot write.",
      "Experiments and gates are changed by Statsig's own request shapes: read the operation's input before sending.",
    ],
    keySource: {
      url: "https://console.statsig.com/api_keys",
      steps: [
        "Open Project Settings, then API Keys, and generate a Console API key.",
        "Choose Read-only, or Write if the Agent should change gates and experiments.",
        "Copy the key; Statsig shows it once.",
      ],
    },
  },
  hosts: ["https://statsigapi.net"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "STATSIG-API-KEY", value: "{key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
