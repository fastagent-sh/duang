import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// CircleCI: a team's pipelines, workflows and jobs, projects, contexts (only the names of their variables), schedules, insights and flaky tests, deploys and policies, through CircleCI's API v2 with a personal API token that a member makes and pastes. It reaches the team's own projects, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against CircleCI with a credential.
// CircleCI answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's owner may not do, which is not the connection's to mend. A list names its next page in `next_page_token`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const next = at(response.body, "next_page_token");
    return typeof next === "string" && next !== ""
      ? { query: { ...input.query, "page-token": next } }
      : null;
  },
};

export const circleci: ProviderDefinition = {
  name: "circleci",
  meta: {
    title: "CircleCI",
    topics: ["code"],
    kind: "app",
    logo,
    summary:
      "A team's CircleCI: pipelines, workflows and jobs (trigger, rerun, cancel, approve), projects, schedules, insights and flaky tests.",
    homepage: "https://circleci.com",
    documentation: "https://circleci.com/docs/api/v2",
    ask: [
      {
        say: "Which workflows failed on main in the last day?",
        operation: "list-pipelines-for-project",
      },
      {
        say: "Rerun the failed jobs of workflow 5034460f.",
        operation: "rerun-workflow",
      },
      {
        say: "Which tests are flaky in the api project?",
        operation: "get-flaky-tests",
      },
    ],
    limits: [
      "It cannot read or set the value of a project's or a context's environment variable: it lists their names and removes them.",
      "It cannot make or read API tokens, checkout keys or webhook signing secrets.",
      "It reaches only the projects the token's owner can see.",
    ],
    keySource: {
      url: "https://app.circleci.com/settings/user/tokens",
      steps: [
        "Open User Settings, then Personal API Tokens.",
        "Create a new token and name it.",
        "Copy the token; CircleCI shows it once.",
      ],
    },
  },
  hosts: ["https://circleci.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Circle-Token", value: "{key}" }],
  },
  failure,
  operations: paged(generated, "page-token", PAGES),
};
