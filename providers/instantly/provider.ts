import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Instantly: a team's Instantly cold-email outreach: campaigns (start, pause, update), leads and lead lists, sending accounts and their warmup and deliverability, emails and replies, analytics, tags, block lists, custom tags and its AI agents, through Instantly's API (version 2) with an API key that a member makes and pastes. It is the team's own workspace, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Instantly with a credential.
// Instantly answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a key without the scope, which is not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const instantly: ProviderDefinition = {
  name: "instantly",
  meta: {
    title: "Instantly",
    topics: ["gtm"],
    kind: "app",
    logo,
    summary:
      "A team's Instantly: campaigns, leads, sending accounts and warmup, emails and replies, analytics, tags and AI agents.",
    homepage: "https://instantly.ai",
    documentation: "https://developer.instantly.ai",
    ask: [
      {
        say: "Which campaigns are active, and what are their reply rates?",
        operation: "list-campaign",
      },
      { say: "Pause the Q2 outbound campaign.", operation: "pause-campaign" },
      {
        say: "Add ana@example.com as a lead to the Q2 outbound campaign.",
        operation: "create-lead",
      },
    ],
    limits: [
      "Starting a campaign sends cold email from the team's accounts to real recipients, and cannot be recalled.",
      "It cannot make or read API keys, or the IMAP and SMTP passwords of a sending account, so accounts are listed and paused but not added.",
      "Creating a campaign takes a schedule and sequences that its example shapes do not cover; it is not available.",
    ],
    keySource: {
      url: "https://app.instantly.ai/app/settings/integrations",
      steps: [
        "Open Settings, then Integrations, then API Keys.",
        "Create a key, with only the scopes the Agent needs.",
        "Copy the key; Instantly shows it once.",
      ],
    },
  },
  hosts: ["https://api.instantly.ai"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
