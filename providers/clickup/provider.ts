import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// ClickUp: a team's ClickUp workspaces: spaces, folders and lists, tasks and their comments, checklists, dependencies and custom fields, time tracking, goals, views, docs, tags, members and guests, through ClickUp's API (version 2) with a personal API token that a member makes and pastes. It acts as that member, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against ClickUp with a credential.
// ClickUp answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's owner may not do, which is not the connection's to mend. The token goes in the Authorization header as it is, without Bearer.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const clickup: ProviderDefinition = {
  name: "clickup",
  meta: {
    title: "ClickUp",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's ClickUp: spaces, folders, lists, tasks and comments, checklists, custom fields, time tracking, goals, views, tags and members.",
    homepage: "https://clickup.com",
    documentation: "https://developer.clickup.com/reference",
    ask: [
      {
        say: "Which tasks in the Launch list are overdue and unassigned?",
        operation: "get-tasks",
      },
      {
        say: "Create a task 'Prepare the demo' in the Launch list, due Friday.",
        operation: "create-task",
      },
      { say: "Log 30 minutes against task 86a1.", operation: "tracktime" },
    ],
    limits: [
      "A task's record carries the token of its public share link, which is returned as ClickUp sends it and stored with the call.",
      "It cannot read or make OAuth tokens or a webhook's secret, or upload attachments, which take a multipart body.",
      "It acts as the token's owner and reaches the workspaces that member belongs to.",
    ],
    keySource: {
      url: "https://app.clickup.com/settings/apps",
      steps: [
        "Open your avatar menu, then Settings, then Apps.",
        "Under API Token, generate a personal token.",
        "Copy the token; it begins with pk_.",
      ],
    },
  },
  hosts: ["https://api.clickup.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "{key}" }],
  },
  failure,
  operations: operationsOf(generated),
};
