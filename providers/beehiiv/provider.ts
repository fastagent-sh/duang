import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// beehiiv: a team's beehiiv newsletter: posts (create, update, list), subscriptions and their tags, custom fields, segments and lists, automations and journeys, polls, referral programs, ad network offers and reports, authors and exports, through beehiiv's API (version 2) with an API key that a member makes and pastes. It is the team's own publication account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against beehiiv with a credential.
// beehiiv answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a plan or a permission the key lacks (some endpoints are for Pro or Enterprise), which is not the connection's to mend. Almost every operation takes the publication's id (pub_...), which the publications operation lists. The names are those of the API's operations: -index lists, -show reads one.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const beehiiv: ProviderDefinition = {
  name: "beehiiv",
  meta: {
    title: "beehiiv",
    topics: ["content"],
    kind: "app",
    logo,
    summary:
      "A team's beehiiv: posts, subscriptions, tags and custom fields, segments, automations, polls, referral programs and ad network reports.",
    homepage: "https://www.beehiiv.com",
    documentation: "https://developers.beehiiv.com/api-reference",
    ask: [
      {
        say: "How many subscribers did the newsletter gain this month?",
        operation: "publications-index",
      },
      {
        say: "Add ana@example.com as a subscriber to the newsletter.",
        operation: "subscriptions-create",
      },
      {
        say: "Show the stats of the last published post.",
        operation: "posts-index",
      },
    ],
    limits: [
      "A published post or an email sent to subscribers reaches real readers, and cannot be recalled.",
      "It cannot make or read API keys.",
      "Some endpoints need the Pro or Enterprise plan, and the key's scopes decide what it may do.",
    ],
    keySource: {
      url: "https://app.beehiiv.com/settings",
      steps: [
        "Open Settings, then Workspace Settings > API (requires Owner or Admin role).",
        "Under API Keys, click Create New API Key and name it.",
        "Copy the key immediately; beehiiv shows it once.",
      ],
    },
  },
  hosts: ["https://api.beehiiv.com/v2"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
