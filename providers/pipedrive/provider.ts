import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Pipedrive: a team's Pipedrive CRM: deals, persons, organizations, leads, activities, notes, products, pipelines and stages, custom fields, files' records, goals, mail threads, users and roles, and search, through Pipedrive's API (versions 1 and 2, the operations of version 2 named with v2- in front) with a personal API token that a member makes and pastes. It acts as that member, in the member's company, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Pipedrive with a credential.
// Pipedrive answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the member's permissions do not allow, which is not the connection's to mend. A list names its next page in `additional_data.pagination.next_start`, with `start` as the query.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const pipedrive: ProviderDefinition = {
  name: "pipedrive",
  meta: {
    title: "Pipedrive",
    topics: ["gtm"],
    kind: "app",
    logo,
    summary:
      "A team's Pipedrive: deals, persons, organizations, leads, activities, notes, products, pipelines, custom fields and search.",
    homepage: "https://www.pipedrive.com",
    documentation: "https://developers.pipedrive.com/docs/api/v1",
    ask: [
      {
        say: "Which open deals have no activity planned?",
        operation: "v2-get-deals",
      },
      {
        say: "Add a person Ana Silva at Acme with the email ana@example.com.",
        operation: "v2-add-person",
      },
      {
        say: "Schedule a call with Ana for Thursday at 10:00.",
        operation: "v2-add-activity",
      },
    ],
    limits: [
      "It cannot make or read API tokens, OAuth tokens or the basic-auth passwords of webhooks.",
      "It cannot upload files, which take a multipart body, and a few operations that take a form are not reached.",
      "It acts as the token's owner and sees what that member's permissions allow.",
    ],
    keySource: {
      url: "https://app.pipedrive.com/settings/api",
      steps: [
        "Open your profile menu, then Personal preferences, and the API tab.",
        "Copy your personal API token.",
        "Pipedrive shows it on that page; it grants the member's own access.",
      ],
    },
  },
  hosts: ["https://api.pipedrive.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "x-api-token", value: "{key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
