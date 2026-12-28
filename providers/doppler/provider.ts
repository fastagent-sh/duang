import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Doppler: a team's Doppler workplace, without the secrets themselves: projects, environments and configs (create, clone, lock, inherit, trusted IPs, rollback), change requests and their policies, integrations and syncs, groups, members and invites, roles, service accounts, webhooks and the audit and activity logs, through Doppler's API with a personal or service account token that a member makes and pastes. It is the team's own workplace, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Doppler with a credential.
// Doppler answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's role does not allow, which is not the connection's to mend. The operations that read, set, delete or download secrets, and the ones that make or read tokens, are left out. Names are made from the reference pages, so a few are a method and a path.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const doppler: ProviderDefinition = {
  name: "doppler",
  meta: {
    title: "Doppler",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Doppler workplace, without secret values: projects, environments, configs, change requests, integrations, groups, members and logs.",
    homepage: "https://www.doppler.com",
    documentation: "https://docs.doppler.com/reference/api",
    ask: [
      {
        say: "Lock the production config of the api project.",
        operation: "configs-lock",
      },
      {
        say: "Which configs does the api project have?",
        operation: "configs-list",
      },
      {
        say: "Who changed the staging config last week?",
        operation: "config-logs-list",
      },
    ],
    limits: [
      "Deleting a project, an environment or a config deletes the secrets in it, and cannot be undone.",
      "It cannot read, set or download secrets, or make or read tokens, which are credentials.",
      "It reaches the workplace the token belongs to, at the role the token has.",
    ],
    keySource: {
      url: "https://dashboard.doppler.com/workplace/tokens",
      steps: [
        "Open the workplace's Access, then Personal or Service Account tokens.",
        "Create a token at the lowest role that works.",
        "Copy the token; Doppler shows it once.",
      ],
    },
  },
  hosts: ["https://api.doppler.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
