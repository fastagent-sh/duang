import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Intercom: a team's Intercom contacts and companies, conversations and tickets, articles and help centers, news, tags, segments, data attributes and events, and messages, through Intercom's REST API (version 2.11) with an access token from the team's app. It is the team's own workspace, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Intercom with a credential.
// Intercom answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's app may not do, which is not the connection's to mend. A workspace lives in one region (US, EU or Australia), and a token reaches only its own. A list names its next page in `pages.next.starting_after`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const next = at(response.body, "pages", "next", "starting_after");
    return typeof next === "string"
      ? { query: { ...input.query, starting_after: next } }
      : null;
  },
};

export const intercom: ProviderDefinition = {
  name: "intercom",
  meta: {
    title: "Intercom",
    topics: ["support"],
    kind: "app",
    logo,
    summary:
      "A team's Intercom: contacts and companies, conversations and tickets, articles, news, tags, segments, data attributes and messages.",
    homepage: "https://www.intercom.com",
    documentation: "https://developers.intercom.com/docs/references/rest-api",
    ask: [
      {
        say: "Which open conversations have not had a reply in a day?",
        operation: "search-conversations",
      },
      {
        say: "Reply to conversation 215 saying the fix shipped.",
        operation: "reply-conversation",
      },
      {
        say: "Find the contact for ana@example.com and tag them as beta.",
        operation: "search-contacts",
      },
    ],
    limits: [
      "A reply, a message or a news item reaches real customers, and cannot be recalled.",
      "Select US (`api.intercom.io`), EU (`api.eu.intercom.io`), or Australia (`api.au.intercom.io`) to match your workspace.",
      "It cannot make or read access tokens, or the secrets of a webhook.",
    ],
    keySource: {
      url: "https://app.intercom.com/a/apps/_/developer-hub",
      steps: [
        "Open Developer Hub and create an app, or choose an existing one.",
        "Under Authentication, copy the access token with the permissions the Agent needs.",
        "Select your workspace region (US, EU, or Australia) and save the token here.",
      ],
    },
  },
  hosts: [
    "https://api.intercom.io",
    "https://api.eu.intercom.io",
    "https://api.au.intercom.io",
  ],
  headers: { Accept: "application/json", "Intercom-Version": "2.11" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Region",
        options: [
          { value: "api.intercom.io", label: "US (api.intercom.io)" },
          { value: "api.eu.intercom.io", label: "EU (api.eu.intercom.io)" },
          {
            value: "api.au.intercom.io",
            label: "Australia (api.au.intercom.io)",
          },
        ],
      },
      { name: "key", label: "Access token" },
    ],
    inject: [
      { in: "host", value: "{region}", mode: "replace" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations: paged(generated, "starting_after", PAGES),
};
