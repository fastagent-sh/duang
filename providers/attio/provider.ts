import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Attio: a team's Attio CRM: objects, records (people, companies, deals and custom objects), their attributes and select options, lists and entries, notes, tasks, comments, meetings and call recordings, threads, views and workspace members, through Attio's API with an access token that an admin makes and pastes. It is the team's own workspace, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Attio with a credential.
// Attio answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for a token without the scope, which is not the connection's to mend.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const attio: ProviderDefinition = {
  name: "attio",
  meta: {
    title: "Attio",
    topics: ["gtm"],
    kind: "app",
    logo,
    summary:
      "A team's Attio CRM: records of people, companies and deals, lists and entries, notes, tasks, comments, meetings and attributes.",
    homepage: "https://attio.com",
    documentation: "https://docs.attio.com/rest-api/overview",
    ask: [
      {
        say: "Find the company record for acme.com and list its open deals.",
        operation: "search-records",
      },
      {
        say: "Add a note to the Acme deal saying the contract was sent.",
        operation: "create-a-note",
      },
      {
        say: "Create a task for me to follow up with Ana next Tuesday.",
        operation: "create-a-task",
      },
    ],
    limits: [
      "It cannot make or read access tokens or a webhook's secret.",
      "It cannot upload a file, which takes a multipart body.",
      "It reaches only the workspace the token belongs to, with the scopes the token was given.",
    ],
    keySource: {
      url: "https://app.attio.com/settings/developers",
      steps: [
        "Open Workspace settings, then Developers, and create an integration.",
        "Under Access tokens, create a token with only the scopes the Agent needs.",
        "Copy the token; Attio shows it once.",
      ],
    },
  },
  hosts: ["https://api.attio.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
