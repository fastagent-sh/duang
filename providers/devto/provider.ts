import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// DEV: a member's account on DEV (dev.to), which runs on Forem: articles (publish, draft, update, unpublish, preview and search), comments, reactions and follows, tags, organizations and their articles, readings and analytics, listings, events, pages and, for admins, badges, billboards and concepts, through the Forem API (version 1) with an API key that the member makes and pastes. It posts as that member, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against DEV with a credential.
// DEV answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for what the member's role may not do (the admin operations need an admin), which is not the connection's to mend. The API's version is chosen by the Accept header, which is sent. A list is paged by `page` and `per_page`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const devto: ProviderDefinition = {
  name: "devto",
  meta: {
    title: "DEV",
    topics: ["content"],
    kind: "app",
    logo,
    summary:
      "A member's DEV (Forem) account: articles, comments, reactions, tags, organizations, analytics, listings and events, and admin badges.",
    homepage: "https://dev.to",
    documentation: "https://developers.forem.com/api/v1",
    ask: [
      {
        say: "Publish this draft as an article tagged webdev and ai.",
        operation: "create-article",
      },
      {
        say: "How did my articles do this month?",
        operation: "get-api-analytics-totals",
      },
      { say: "Unpublish my last article.", operation: "unpublish-article" },
    ],
    limits: [
      "Publishing an article posts it under the member's name, and followers are notified.",
      "It cannot make or read API keys.",
      "The admin operations work only for a member who is an admin of the community.",
    ],
    keySource: {
      url: "https://dev.to/settings/extensions",
      steps: [
        "Open Settings, then Extensions.",
        "Under DEV Community API Keys, generate a key and name it.",
        "Copy the key.",
      ],
    },
  },
  hosts: ["https://dev.to"],
  headers: { Accept: "application/vnd.forem.api-v1+json" },
  auth: {
    inject: [{ in: "header", name: "api-key", value: "{key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
