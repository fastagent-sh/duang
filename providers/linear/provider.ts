import {
  at,
  inGroup,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { agentsOperations } from "./agents";
import { customersOperations } from "./customers";
import { initiativesOperations } from "./initiatives";
import { integrationsOperations } from "./integrations";
import { issuesOperations } from "./issues";
import { logo } from "./logo";
import { projectsOperations } from "./projects";
import { releasesOperations } from "./releases";
import { workspaceOperations } from "./workspace";

// Linear's public API, which is GraphQL: one endpoint, and every operation is one field, which a
// request names in a document of one query or mutation, with its arguments as variables. A team
// connects it with a personal API key that a member makes and pastes, and what the key reaches is
// what that member may. It is the team's own account: served only by the team's connection, and
// never priced.
//
// Everything the schema has (the SDL that Linear publishes with its SDK) except what takes or
// gives a credential, what is a person's own sign-in, and what deletes the whole workspace: a
// call's request and response are stored, and a credential is not kept there. So there is no way
// to make or rotate an API key, a webhook secret or an OAuth application's secret, or to connect
// an integration (those take the code of an OAuth exchange); those stay in Linear's settings.
// Fields that hold such values are left out of every answer. providers/linear/generate.ts writes
// the operations and says what it left out and why.
//
// Written from the schema, not yet from recorded responses: the examples are made up to fit the
// schema, and what a key's answer looks like has not been checked.
//
// Linear answers a missing or unknown key with HTTP 401 `AUTHENTICATION_ERROR`, a key that may
// not do what a call asks with `FORBIDDEN`, and a query that costs more than 10,000 (or more than
// the key's hourly allowance) with `RATELIMITED` or an `INPUT_ERROR` that says it is too complex.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  const code = at(response.body, "errors", 0, "extensions", "code");
  if (code === "AUTHENTICATION_ERROR") return "credential_refused";
  if (code === "RATELIMITED") return "rate_limited";
  if (code === "FORBIDDEN" || response.status === 403)
    return "provider_rejected";
  return undefined;
};

export const linear: ProviderDefinition = {
  name: "linear",
  meta: {
    title: "Linear",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A team's Linear workspace: issues, comments, projects, cycles, initiatives, documents, customer requests and releases.",
    homepage: "https://linear.app",
    documentation: "https://linear.app/developers",
    ask: [
      {
        say: "Which issues assigned to me are in progress?",
        operation: "issues",
      },
      {
        say: "Open an issue in the Platform team: the login test is flaky.",
        operation: "issue-create",
      },
      {
        say: "Move ENG-123 to Done.",
        operation: "issue-update",
      },
    ],
    limits: [
      "It cannot make or rotate an API key, a webhook's secret or an OAuth application's secret, or connect an integration, which takes the code of an OAuth exchange.",
      "It cannot upload a file, sign a person in or out, manage the addresses that take in mail, or delete the whole workspace.",
      "An answer shows the fields of a thing and the few it belongs to (an issue's state, assignee, team and project), not free-form JSON.",
      "A request that costs more than 10,000 is refused: ask for 50 or fewer at a time.",
      "It reaches what the member who made the key may.",
    ],
    keySource: {
      url: "https://linear.app/settings/account/security",
      steps: [
        "Open Security & access in your account settings.",
        "Under Personal API keys, create a new key and name it.",
        "Copy the key; Linear shows it once.",
      ],
    },
  },
  hosts: ["https://api.linear.app"],
  headers: { Accept: "application/json" },
  // A personal API key is sent as-is (`Authorization: {key}`), while OAuth access tokens use
  // `Authorization: Bearer {key}`.
  auth: {
    oauth: {
      app: "linear",
      authorizeUrl: "https://linear.app/oauth/authorize",
      tokenUrl: "https://api.linear.app/oauth/token",
      scopeSeparator: ",",
      scopes: ["read", "write", "issues:create", "comments:create"],
      authorizeParams: { prompt: "consent" },
      pkce: true,
      clientAuth: "body",
      tokenFormat: "form",
      allowApiKey: true,
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
      account: {
        url: "https://api.linear.app/graphql",
        method: "POST",
        body: { query: "{ viewer { id name email avatarUrl } }" },
        subject: (account) => at(account, "data", "viewer", "id"),
        label: (account) =>
          at(account, "data", "viewer", "email") ??
          at(account, "data", "viewer", "name"),
        avatar: (account) => at(account, "data", "viewer", "avatarUrl"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "{key}" }],
  },
  failure,
  operations: [
    ...inGroup("Issues", issuesOperations),
    ...inGroup("Projects", projectsOperations),
    ...inGroup("Initiatives", initiativesOperations),
    ...inGroup("Customers", customersOperations),
    ...inGroup("Releases", releasesOperations),
    ...inGroup("Agents", agentsOperations),
    ...inGroup("Workspace", workspaceOperations),
    ...inGroup("Integrations", integrationsOperations),
  ],
};
