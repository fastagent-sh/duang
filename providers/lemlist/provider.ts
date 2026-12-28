import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// lemlist: a team's lemlist outreach account: campaigns (create, start, pause, archive, duplicate, stats and exports), leads and their status, contacts and companies with their lists and notes, unsubscribes, schedules, enrichment, calls, inbox and activities, hooks and team settings, through lemlist's API (version 2) with an API key that a member makes and pastes. It sends mail as the team's senders, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against lemlist with a credential.
// lemlist answers 401 for a key it does not know, which the engine reads as a refused credential by default, and 403 for a plan or a permission the key lacks, which is not the connection's to mend. The key is sent as HTTP Basic, with the key as the password (lemlist reads no user, so any name is sent). Names are made from the method and the path, so get-campaigns lists and post-campaigns makes one.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const lemlist: ProviderDefinition = {
  name: "lemlist",
  meta: {
    title: "lemlist",
    topics: ["gtm"],
    kind: "app",
    logo,
    summary:
      "A team's lemlist: campaigns and their stats, leads, contacts and companies, unsubscribes, enrichment, calls, inbox activities and hooks.",
    homepage: "https://www.lemlist.com",
    documentation: "https://developer.lemlist.com/api-reference",
    ask: [
      {
        say: "Add ana@example.com to the outbound campaign.",
        operation: "post-campaigns-campaign-id-leads",
      },
      {
        say: "How did last week's campaigns perform?",
        operation: "get-campaigns-reports",
      },
      {
        say: "Pause the outbound campaign.",
        operation: "post-campaigns-campaign-id-pause",
      },
    ],
    limits: [
      "Starting a campaign or adding a lead to a running one sends real email from the team's senders, and a sent email cannot be recalled.",
      "Enrichment spends the account's credits on each call.",
      "It cannot make or read API keys, or the SMTP and IMAP passwords of a sender.",
    ],
    keySource: {
      url: "https://app.lemlist.com/settings/integrations",
      steps: [
        "Open Settings, then Integrations, then API.",
        "Generate an API key.",
        "Copy the key.",
      ],
    },
  },
  hosts: ["https://api.lemlist.com/api"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "basic", username: "duang", password: "{key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
