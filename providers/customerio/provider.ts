import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Customer.io: a team's Customer.io workspace through its App API: campaigns and broadcasts and their metrics, messages and deliveries, transactional messages (send), customers and their attributes and activities, segments, collections, snippets, newsletters, sender identities, exports and workspaces, with a private App API key that an admin makes and pastes. It is the team's own workspace, so it is served only by the team's connection, and is never priced or routed. The Track API, which takes the people and events of the app, is another key and another address, and is not reached.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Customer.io with a credential.
// Customer.io answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for what the key's scope does not allow, which is not the connection's to mend. A workspace lives in one region (US or EU), and a key reaches only its own: for the EU, call api-eu.customer.io.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const customerio: ProviderDefinition = {
  name: "customerio",
  meta: {
    title: "Customer.io",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's Customer.io App API: campaigns, broadcasts and metrics, messages, transactional sends, customers, segments and newsletters.",
    homepage: "https://customer.io",
    documentation: "https://docs.customer.io/api/app",
    ask: [
      {
        say: "How did last week's campaigns perform?",
        operation: "list-campaigns",
      },
      {
        say: "Send the receipt transactional message to ana@example.com.",
        operation: "send-email",
      },
      {
        say: "Which customers are in the churn-risk segment?",
        operation: "list-segments",
      },
    ],
    limits: [
      "A transactional message or a broadcast reaches real customers, and cannot be recalled.",
      "It does not reach the Track API (identifying people, tracking events), which takes a different key at track.customer.io.",
      "It cannot make or read API keys; select US (`api.customer.io`) or EU (`api-eu.customer.io`) to match your workspace.",
    ],
    keySource: {
      url: "https://fly.customer.io/settings/api_credentials?keyType=app",
      steps: [
        "Open Settings, then API Credentials, and the App API Keys tab.",
        "Create a key, and name it for what it is for.",
        "Select your workspace region (US or EU) and save the key here; Customer.io shows it once.",
      ],
    },
  },
  hosts: ["https://api.customer.io", "https://api-eu.customer.io"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Region",
        options: [
          { value: "api.customer.io", label: "US (api.customer.io)" },
          { value: "api-eu.customer.io", label: "EU (api-eu.customer.io)" },
        ],
      },
      { name: "key", label: "App API key" },
    ],
    inject: [
      { in: "host", value: "{region}", mode: "replace" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations: operationsOf(generated),
};
