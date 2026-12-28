import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Pulumi Cloud: a team's stacks and their updates, deployments, ESC environments (without their values), policy packs, Insights resources, teams, members and audit logs, through the Pulumi Cloud API with an access token that a member makes and pastes. It is the team's own organization, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Pulumi Cloud with a credential.
// Pulumi Cloud answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's owner may not do, which is not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const pulumi: ProviderDefinition = {
  name: "pulumi",
  meta: {
    title: "Pulumi Cloud",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Pulumi Cloud: stacks, updates and deployments, ESC environments, policy packs, Insights resources, teams and audit logs.",
    homepage: "https://www.pulumi.com",
    documentation: "https://www.pulumi.com/docs/reference/cloud-rest-api",
    ask: [
      {
        say: "Which stacks does the organization have, and when was each last updated?",
        operation: "search-stacks",
      },
      {
        say: "Pause deployments on the production stack while we investigate.",
        operation: "pause-stack-deployments",
      },
      {
        say: "Who changed the organization's teams this week? Read the audit log.",
        operation: "list-audit-log-events-handler-v2",
      },
    ],
    limits: [
      "It cannot read or set a stack's configuration or secrets, open an environment's values, or make or read access tokens and webhook secrets.",
      "It cannot run the engine's own update protocol, so an update is made by the Pulumi CLI or by a deployment.",
      "It reaches only the organizations the token's owner belongs to.",
    ],
    keySource: {
      url: "https://app.pulumi.com/account/tokens",
      steps: [
        "Open Account settings, then Access Tokens.",
        "Create a personal token, or an organization token to reach only that organization.",
        "Copy the token; Pulumi shows it once.",
      ],
    },
  },
  hosts: ["https://api.pulumi.com"],
  headers: {
    Accept: "application/vnd.pulumi+8",
    "Content-Type": "application/json",
  },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "token {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
