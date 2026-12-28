import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// SendGrid: a team's Twilio SendGrid email: mail send and scheduled sends, marketing contacts, lists, segments, single sends, designs and senders, templates, suppressions, statistics and email activity, domain authentication, verified senders, mail and tracking settings, alerts, teammates and subusers, through SendGrid's v3 API with an API key that an admin makes and pastes. It is the team's own account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against SendGrid with a credential.
// SendGrid answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a key without the scope, which is not the connection's to mend. An account with an EU data residency lives on its own host.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const sendgrid: ProviderDefinition = {
  name: "sendgrid",
  meta: {
    title: "SendGrid",
    topics: ["messaging"],
    kind: "app",
    logo,
    summary:
      "A team's SendGrid: sending mail, marketing contacts and lists, single sends, templates, suppressions, statistics and email activity.",
    homepage: "https://sendgrid.com",
    documentation: "https://www.twilio.com/docs/sendgrid/api-reference",
    ask: [
      {
        say: "Send a plain-text email from alerts@example.com to ana@example.com about the outage.",
        operation: "send-mail",
      },
      {
        say: "How many emails were delivered, opened and bounced this week?",
        operation: "list-stat",
      },
      {
        say: "Add ana@example.com to the marketing contacts.",
        operation: "update-contact",
      },
    ],
    limits: [
      "Sending mail and single sends reach real recipients, and cannot be recalled.",
      "It cannot make, list or read API keys, event webhook signing keys, or the secrets of SSO and integrations.",
      "It does not reach legacy marketing campaigns or IP management; select Global (`api.sendgrid.com`) or EU (`api.eu.sendgrid.com`).",
    ],
    keySource: {
      url: "https://app.sendgrid.com/settings/api_keys",
      steps: [
        "Open Settings, then API Keys, and create an API key.",
        "Choose Restricted Access, with only the scopes the Agent needs, such as Mail Send and Marketing.",
        "Select your SendGrid region (Global / US or EU) and save the key here; SendGrid shows it once.",
      ],
    },
  },
  hosts: ["https://api.sendgrid.com", "https://api.eu.sendgrid.com"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Region",
        options: [
          {
            value: "api.sendgrid.com",
            label: "Global / US (api.sendgrid.com)",
          },
          { value: "api.eu.sendgrid.com", label: "EU (api.eu.sendgrid.com)" },
        ],
      },
      { name: "key", label: "API key", placeholder: "SG...." },
    ],
    inject: [
      { in: "host", value: "{region}", mode: "replace" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations: operationsOf(generated),
};
