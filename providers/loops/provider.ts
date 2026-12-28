import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Loops: a team's Loops email for SaaS: contacts and their properties, audience segments, mailing lists, campaigns and campaign groups, transactional emails, events, themes and components, suppressions and dedicated sending IPs, through Loops's API with an API key that a member makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Loops with a credential.
// Loops answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for what the key may not do, which is not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const loops: ProviderDefinition = {
  name: "loops",
  meta: {
    title: "Loops",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's Loops: contacts and properties, segments, mailing lists, campaigns, transactional emails, events, themes and suppressions.",
    homepage: "https://loops.so",
    documentation: "https://loops.so/docs/api-reference",
    ask: [
      {
        say: "Add ana@example.com as a contact on the product-updates list.",
        operation: "create-contact",
      },
      {
        say: "Send the password-reset transactional email to ana@example.com.",
        operation: "send-transactional-email",
      },
      {
        say: "How did the last campaign perform?",
        operation: "get-campaign-metrics",
      },
    ],
    limits: [
      "Sending a transactional email or sending an event that triggers a loop reaches real recipients, and cannot be recalled.",
      "It cannot make, list or read API keys.",
      "It reaches one team's account, the one the key belongs to.",
    ],
    keySource: {
      url: "https://app.loops.so/settings?page=api",
      steps: [
        "Open Settings, then API, and generate a key.",
        "Name it for what it is for.",
        "Copy the key; Loops shows it once.",
      ],
    },
  },
  hosts: ["https://app.loops.so/api"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
