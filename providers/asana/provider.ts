import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Asana: a team's Asana tasks, projects, sections, portfolios, goals, custom fields, teams, users, comments and attachments' records, through Asana's API with a personal access token that a member makes and pastes. It acts as that member in the team's workspaces, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Asana with a credential.
// Asana answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's owner may not do, which is not the connection's to mend. A list names its next page in `next_page.offset`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const offset = at(response.body, "next_page", "offset");
    return typeof offset === "string"
      ? { query: { ...input.query, offset } }
      : null;
  },
};

export const asana: ProviderDefinition = {
  name: "asana",
  meta: {
    title: "Asana",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Asana: tasks, projects, sections, portfolios, goals, custom fields, teams, comments and members.",
    homepage: "https://asana.com",
    documentation: "https://developers.asana.com/reference",
    ask: [
      {
        say: "Which tasks assigned to me are overdue?",
        operation: "get-tasks",
      },
      {
        say: "Create a task 'Review launch checklist' in the Launch project, due Friday.",
        operation: "create-task",
      },
      { say: "Mark task 120934 as complete.", operation: "update-task" },
    ],
    limits: [
      "It cannot make or read webhooks, whose secrets are credentials, or access tokens.",
      "It cannot upload an attachment: that takes a file in a multipart body.",
      "It acts as the token's owner and reaches only what that member can see.",
    ],
    keySource: {
      url: "https://app.asana.com/0/my-apps",
      steps: [
        "Open My Settings, then Apps, and Manage Developer Apps.",
        "Under Personal access tokens, create a new token.",
        "Copy the token; Asana shows it once.",
      ],
    },
  },
  hosts: ["https://app.asana.com/api/1.0"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(generated, "offset", PAGES),
};
