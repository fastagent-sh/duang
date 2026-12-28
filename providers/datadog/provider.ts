import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Datadog: a team's monitors, dashboards, metrics, logs, events, downtimes, SLOs, synthetic tests, incidents, on-call, status pages, teams and users, through Datadog's API with an API key and an application key that an admin makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Datadog with a credential.
// A Datadog account lives on one site (datadoghq.com, datadoghq.eu, us3, us5, ap1, ap2), and a key reaches only its own: a call to the wrong site is answered 403, which is a rejection and not a refused credential, so the connection stays in use. The operations of version 1 of the API are named with a v1 in front.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const datadog: ProviderDefinition = {
  name: "datadog",
  meta: {
    title: "Datadog",
    topics: ["monitoring"],
    kind: "app",
    logo,
    summary:
      "A team's Datadog: monitors, dashboards, metrics, logs, events, downtimes, SLOs, synthetics, incidents, on-call and teams.",
    homepage: "https://www.datadoghq.com",
    documentation: "https://docs.datadoghq.com/api",
    ask: [
      {
        say: "Which monitors are alerting right now?",
        operation: "v1-list-monitors",
      },
      {
        say: "Cancel the downtime on the checkout monitors; the deploy is done.",
        operation: "cancel-downtime",
      },
      {
        say: "What was the p95 latency of the api service over the last day?",
        operation: "v1-query-metrics",
      },
    ],
    limits: [
      "Select the Datadog site matching your organization (US1, EU1, US3, US5, AP1, or AP2); keys reach only their own site.",
      "It cannot make or read API keys and application keys, or the credentials of an integration.",
      "It does not reach the integrations, security products, cost and usage reports.",
      "Operations of version 1 are named with a v1 in front; those of version 2 are not.",
    ],
    keySource: {
      url: "https://app.datadoghq.com/organization-settings/api-keys",
      steps: [
        "Open Organization Settings, then API Keys, and create a key (on your Datadog site's dashboard).",
        "Open Application Keys and create a key, with scopes limited to what the Agent needs.",
        "Select your Datadog site and save both keys here; Datadog shows the application key once.",
      ],
    },
  },
  hosts: [
    "https://api.datadoghq.com",
    "https://api.datadoghq.eu",
    "https://api.us3.datadoghq.com",
    "https://api.us5.datadoghq.com",
    "https://api.ap1.datadoghq.com",
    "https://api.ap2.datadoghq.com",
  ],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "site",
        label: "Site",
        options: [
          { value: "api.datadoghq.com", label: "US1 (api.datadoghq.com)" },
          { value: "api.datadoghq.eu", label: "EU1 (api.datadoghq.eu)" },
          {
            value: "api.us3.datadoghq.com",
            label: "US3 (api.us3.datadoghq.com)",
          },
          {
            value: "api.us5.datadoghq.com",
            label: "US5 (api.us5.datadoghq.com)",
          },
          {
            value: "api.ap1.datadoghq.com",
            label: "AP1 (api.ap1.datadoghq.com)",
          },
          {
            value: "api.ap2.datadoghq.com",
            label: "AP2 (api.ap2.datadoghq.com)",
          },
        ],
      },
      { name: "apiKey", secret: true, label: "API key" },
      { name: "applicationKey", secret: true, label: "Application key" },
    ],
    inject: [
      { in: "host", value: "{site}", mode: "replace" },
      { in: "header", name: "DD-API-KEY", value: "{apiKey}" },
      { in: "header", name: "DD-APPLICATION-KEY", value: "{applicationKey}" },
    ],
  },
  failure,
  operations: operationsOf(generated),
};
