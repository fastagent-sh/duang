import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Braze: a team's Braze reporting: campaigns, Canvases, segments, news feed cards and content blocks and email templates (their details and analytics), custom events, session and user counts, send analytics, scheduled sends and email suppression lists, through Braze's REST API with an API key that an admin makes and pastes. It is the team's own workspace, so it is served only by the team's connection, and is never priced or routed. The document it is made from describes the reporting endpoints, not the sending of messages or tracking of users.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Braze with a credential.
// A Braze workspace lives on one instance, whose REST endpoint a key reaches only: every instance is a host and the first is the default. Braze answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a key without the permission, which is not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const braze: ProviderDefinition = {
  name: "braze",
  meta: {
    title: "Braze",
    topics: ["support"],
    kind: "app",
    logo,
    summary:
      "A team's Braze reporting: campaigns, Canvases, segments, content blocks, templates, events, user counts and send analytics.",
    homepage: "https://www.braze.com",
    documentation: "https://www.braze.com/docs/api/basics",
    ask: [
      {
        say: "How did last week's campaigns perform?",
        operation: "campaign-analytics",
      },
      {
        say: "Which segments do we have, and how big is each?",
        operation: "segment-list",
      },
      {
        say: "Which email addresses have hard bounced?",
        operation: "query-hard-bounced-emails",
      },
    ],
    limits: [
      "It reads reports and details and does not send messages, track users or export user data: those endpoints are not in the document it is made from.",
      "Select the Braze instance matching your workspace (for example EU-01 `rest.fra-01.braze.eu`); a key reaches only its own instance.",
      "It reaches only what the key's permissions allow.",
    ],
    keySource: {
      url: "https://dashboard.braze.com/app_settings/developer_console/apisettings",
      steps: [
        "Open Settings, then APIs and Identifiers, and create a new API key.",
        "Grant it only the permissions the Agent needs, such as campaigns.list and segments.list.",
        "Copy the key, select the REST endpoint instance shown on the same page, and save both here.",
      ],
    },
  },
  hosts: [
    "https://rest.iad-01.braze.com",
    "https://rest.iad-02.braze.com",
    "https://rest.iad-03.braze.com",
    "https://rest.iad-04.braze.com",
    "https://rest.iad-05.braze.com",
    "https://rest.iad-06.braze.com",
    "https://rest.iad-07.braze.com",
    "https://rest.iad-08.braze.com",
    "https://rest.fra-01.braze.eu",
    "https://rest.fra-02.braze.eu",
    "https://rest.au-01.braze.com",
    "https://rest.id-01.braze.com",
  ],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "instance",
        label: "Instance",
        options: [
          {
            value: "rest.iad-01.braze.com",
            label: "US-01 (rest.iad-01.braze.com)",
          },
          {
            value: "rest.iad-02.braze.com",
            label: "US-02 (rest.iad-02.braze.com)",
          },
          {
            value: "rest.iad-03.braze.com",
            label: "US-03 (rest.iad-03.braze.com)",
          },
          {
            value: "rest.iad-04.braze.com",
            label: "US-04 (rest.iad-04.braze.com)",
          },
          {
            value: "rest.iad-05.braze.com",
            label: "US-05 (rest.iad-05.braze.com)",
          },
          {
            value: "rest.iad-06.braze.com",
            label: "US-06 (rest.iad-06.braze.com)",
          },
          {
            value: "rest.iad-07.braze.com",
            label: "US-07 (rest.iad-07.braze.com)",
          },
          {
            value: "rest.iad-08.braze.com",
            label: "US-08 (rest.iad-08.braze.com)",
          },
          {
            value: "rest.fra-01.braze.eu",
            label: "EU-01 (rest.fra-01.braze.eu)",
          },
          {
            value: "rest.fra-02.braze.eu",
            label: "EU-02 (rest.fra-02.braze.eu)",
          },
          {
            value: "rest.au-01.braze.com",
            label: "AU-01 (rest.au-01.braze.com)",
          },
          {
            value: "rest.id-01.braze.com",
            label: "ID-01 (rest.id-01.braze.com)",
          },
        ],
      },
      { name: "key", label: "REST API key" },
    ],
    inject: [
      { in: "host", value: "{instance}", mode: "replace" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations: operationsOf(generated),
};
