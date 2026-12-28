import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { type Generated, LINK_PAGES, operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// GitLab: a team's projects and groups on GitLab.com: repositories, branches, commits, merge requests and approvals, issues and epics, pipelines and jobs, environments and deployments, releases, labels and milestones, packages, snippets and members, through the GitLab REST API with a personal access token that a member makes and pastes. It acts as that member, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against GitLab with a credential.
// GitLab answers 401 for a token it does not know, which the engine reads as a refused credential by default, and 403 for what the token's scopes or the member's role do not allow, which is not the connection's to mend. A list names its next page in the Link header. The document has no operation ids, so each name is a verb and the path: list-projects-merge-requests lists a project's merge requests, and get-projects-merge-requests is one of them.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const gitlab: ProviderDefinition = {
  name: "gitlab",
  meta: {
    title: "GitLab",
    topics: ["code"],
    kind: "app",
    logo,
    summary:
      "A team's GitLab.com: projects, repositories, merge requests, issues, pipelines and jobs, environments, releases, packages and members.",
    homepage: "https://gitlab.com",
    documentation: "https://docs.gitlab.com/api/rest",
    ask: [
      {
        say: "Which merge requests in the web project are waiting for review?",
        operation: "list-projects-merge-requests",
      },
      {
        say: "Open an issue in the api project saying the login page returns 500.",
        operation: "create-projects-issues",
      },
      {
        say: "Which pipelines failed on main today?",
        operation: "list-projects-pipelines",
      },
    ],
    limits: [
      "It cannot make, list or read access tokens, deploy tokens, runner tokens, hook tokens or CI variables' values, which are credentials.",
      "It cannot upload files, which take a multipart body.",
      "It reaches GitLab.com only; a self-managed GitLab has an address of its own.",
      "It acts as the token's owner, with the scopes the token was given.",
    ],
    keySource: {
      url: "https://gitlab.com/-/user_settings/personal_access_tokens",
      steps: [
        "Open Preferences, then Access tokens, and add a new token.",
        "Choose only the scopes the Agent needs (api to change things, read_api to read).",
        "Copy the token; GitLab shows it once.",
      ],
    },
  },
  hosts: ["https://gitlab.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "PRIVATE-TOKEN", value: "{key}" }],
  },
  failure,
  operations: operationsOf(generated).map((operation, index) =>
    (generated[index] as Generated).method === "GET" &&
    (generated[index] as Generated).fields.page !== undefined
      ? { ...operation, pagination: LINK_PAGES }
      : operation,
  ),
};
