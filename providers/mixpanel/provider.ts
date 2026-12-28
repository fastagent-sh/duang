import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Mixpanel: a team's Mixpanel projects: reports and queries (insights, funnels, retention, segmentation, cohorts, activity streams, top events and properties), annotations (read and delete), experiments and feature flags (create, launch, conclude), Lexicon schemas, GDPR retrieval and deletion requests, service accounts, warehouse imports and data pipelines' records, through Mixpanel's query and project management APIs with a service account that an admin makes and pastes. Events are sent to a project with its token, which is not a team's connection, so they are not here. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Mixpanel with a credential.
// Mixpanel answers 401 for a service account it does not know, which the engine reads as a refused credential by default, and 403 for a project or a role the service account does not have, which is not the connection's to mend. The service account's username and secret are sent as HTTP Basic. A project is in the paths or in the `project_id` query. Each data residency (US, EU, India) is a host, and the first is the default. Names are those of the reference pages.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const mixpanel: ProviderDefinition = {
  name: "mixpanel",
  meta: {
    title: "Mixpanel",
    topics: ["analytics"],
    kind: "app",
    logo,
    summary:
      "A team's Mixpanel: insights, funnels and retention queries, cohorts, annotations, experiments, feature flags and Lexicon schemas.",
    homepage: "https://mixpanel.com",
    documentation: "https://docs.mixpanel.com/reference/overview",
    ask: [
      {
        say: "What was the conversion of the signup funnel last month?",
        operation: "funnels-query",
      },
      {
        say: "Which events are the most common this week?",
        operation: "query-top-events",
      },
      {
        say: "Launch the checkout experiment.",
        operation: "launch-experiment",
      },
    ],
    limits: [
      "A GDPR deletion removes a person's data from the project, and cannot be undone.",
      "It cannot send events or profiles, which go to a project with its token, or make or read service account secrets.",
      "Select US (`mixpanel.com`), EU (`eu.mixpanel.com`), or India (`in.mixpanel.com`) to match your data residency.",
    ],
    keySource: {
      url: "https://mixpanel.com/settings/org#service-accounts",
      steps: [
        "Open your organization's Settings > Service Accounts (on your data residency domain).",
        "Create a service account with only the role and projects it needs.",
        "Select your data residency region and save the username and secret here; Mixpanel shows the secret once.",
      ],
    },
  },
  hosts: [
    "https://mixpanel.com",
    "https://eu.mixpanel.com",
    "https://in.mixpanel.com",
  ],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Data residency",
        options: [
          { value: "mixpanel.com", label: "US (mixpanel.com)" },
          { value: "eu.mixpanel.com", label: "EU (eu.mixpanel.com)" },
          { value: "in.mixpanel.com", label: "India (in.mixpanel.com)" },
        ],
      },
      { name: "username", secret: false, label: "Service account username" },
      { name: "secret", secret: true, label: "Service account secret" },
    ],
    inject: [
      { in: "host", value: "{region}", mode: "replace" },
      { in: "basic", username: "{username}", password: "{secret}" },
    ],
  },
  failure,
  operations: operationsOf(generated),
};
