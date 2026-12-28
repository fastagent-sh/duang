import { at, type ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Atlassian: a team's Atlassian Cloud sites through Atlassian's OAuth authorization: for Jira, issues and their comments, worklogs and transitions, JQL search, projects, versions and components, workflows and schemes, users and groups, dashboards and filters (REST API version 3); for Confluence, spaces, pages and blog posts and their versions, comments, labels, tasks, folders, whiteboards and properties (REST API version 2, operations named with confluence- in front). It acts as the member who authorized it, in the sites that member chose, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Atlassian with a credential.
// A site is reached through api.atlassian.com by its cloud id, an input of every operation that list-accessible-sites gives. Atlassian answers 401 for a token it no longer honors, which the engine reads as a refused credential by default, and 403 for what the member or the scopes do not allow, which is not the connection's to mend. The deployer registers the app (OAUTH_ATLASSIAN_CLIENT_ID and OAUTH_ATLASSIAN_CLIENT_SECRET).

export const atlassian: ProviderDefinition = {
  name: "atlassian",
  meta: {
    title: "Atlassian",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Atlassian Cloud: Jira issues, JQL search, projects and workflows, and Confluence spaces, pages, comments and labels.",
    homepage: "https://www.atlassian.com",
    documentation: "https://developer.atlassian.com/cloud",
    ask: [
      {
        say: "Which Jira issues assigned to me are in progress? Search with JQL.",
        operation: "search-and-reconsile-issues-using-jql",
      },
      { say: "Move issue WEB-123 to Done.", operation: "do-transition" },
      {
        say: "Create a Confluence page in the Engineering space with these meeting notes.",
        operation: "confluence-create-page",
      },
    ],
    limits: [
      "Every operation takes the site's cloudId: call list-accessible-sites first, and use the id of the team's site.",
      "It acts as the member who authorized it, within the scopes the member granted; Jira's issue fields differ by project.",
      "It cannot read email addresses, webhooks, the admin key or the properties of apps, or upload attachments.",
      "Operations of Confluence have confluence- in front of their names; those of Jira have none.",
    ],
  },
  hosts: ["https://api.atlassian.com"],
  headers: { Accept: "application/json" },
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  auth: {
    oauth: {
      app: "atlassian",
      authorizeUrl: "https://auth.atlassian.com/authorize",
      tokenUrl: "https://auth.atlassian.com/oauth/token",
      scopes: [
        "offline_access",
        "read:me",
        "read:jira-work",
        "write:jira-work",
        "read:jira-user",
        "manage:jira-project",
        "manage:jira-configuration",
        "read:confluence-content.all",
        "read:confluence-space.summary",
        "write:confluence-content",
        "write:confluence-space",
        "write:confluence-file",
        "read:confluence-props",
        "write:confluence-props",
        "read:confluence-user",
      ],
      // A refresh token comes only with offline access, and the consent screen must be shown.
      authorizeParams: { audience: "api.atlassian.com", prompt: "consent" },
      account: {
        url: "https://api.atlassian.com/me",
        subject: (account) => at(account, "account_id"),
        label: (account) => at(account, "email"),
        avatar: (account) => at(account, "picture"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: operationsOf(generated),
};
