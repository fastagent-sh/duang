import type {
  PaginationDefinition,
  ProviderDefinition,
} from "@duang-ai/engine/definition";
import { type Generated, operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Sentry: a team's errors and issues, releases and deploys, projects and teams, alerts and
// monitors, cron monitors, replays, dashboards and the organization's members, through Sentry's
// API with a Personal Auth Token (`sntryu_...`) — or an Internal Integration / Service Account
// token with the needed scopes — that a member makes and pastes (not an Organization Token, which
// is locked to `org:ci`). It is the team's own account, so it is served only by the team's
// connection, and is never priced or routed.
//
// The operations are Sentry's own OpenAPI document (see generate.ts), read as a team's import of
// it is: each operation takes the document's parameters under their own names. What it leaves out
// is in generated/skipped.ts with the reason: what takes or gives a credential (a call's request
// and response are stored), and what is not sent as JSON.
//
// An organization's data is kept in one region, `us` or `de`, with separate API hosts
// (`us.sentry.io` and `de.sentry.io`). A team's connection supplies `region` (`us` or `de`)
// alongside its token so regional operations route to `us.sentry.io` or `de.sentry.io` via
// `in: "host"`, while control-silo-only endpoints (which return 404 on regional hosts) override
// `operation.auth.inject` to hit `https://sentry.io` directly. A self-hosted Sentry is not reached.
//
// Written from the document: nothing here has been checked against Sentry with a token. A token
// Sentry does not know is HTTP 401, which the engine reads as a refused credential by default.
// A token is made for some scopes, and Sentry answers 403 for what it does not reach. That is the
// token's to widen and not the connection's to mend, so it is a rejection and the connection stays
// in use.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

/**
 * A list is followed by the page the `Link` header names as `next`, unless it says it has no
 * results (`results="false"`): the cursor of that link is the next page's.
 */
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    for (const link of (response.headers.link ?? "").split(/,\s*(?=<)/)) {
      if (!/rel="next"/.test(link) || !/results="true"/.test(link)) continue;
      const cursor = /cursor="([^"]+)"/.exec(link)?.[1];
      if (cursor !== undefined) return { query: { ...input.query, cursor } };
    }
    return null;
  },
};

/**
 * Control-silo-only Sentry endpoints that live exclusively on `https://sentry.io` and answer
 * HTTP 404 on regional hosts (`us.sentry.io` / `de.sentry.io`). Their `operation.auth.inject`
 * omits the `{region}` host prefix so requests hit `https://sentry.io` directly.
 */
const CONTROL_SILO_OPERATIONS = new Set([
  "retrieve-api-index",
  "retrieve-user-details",
  "list-organization-integrations",
  "get-organization-integration",
  "delete-organization-integration",
  "validate-organization-integration-channel",
  "list-organization-integration-channels",
]);

const CONTROL_SILO_AUTH = {
  inject: [
    { in: "header" as const, name: "Authorization", value: "Bearer {key}" },
  ],
};

/** Applies cursor pagination and control-silo host routing overrides. */
function operations() {
  return operationsOf(generated).map((operation, index) => {
    const one = generated[index] as Generated;
    const properties = (one.input.properties ?? {}) as Record<string, unknown>;
    const withPaging =
      one.method === "GET" &&
      properties.cursor !== undefined &&
      one.fields.cursor === "query"
        ? { ...operation, pagination: PAGES }
        : operation;
    return CONTROL_SILO_OPERATIONS.has(one.name)
      ? { ...withPaging, auth: CONTROL_SILO_AUTH }
      : withPaging;
  });
}

export const sentry: ProviderDefinition = {
  name: "sentry",
  meta: {
    title: "Sentry",
    topics: ["monitoring"],
    kind: "app",
    logo,
    summary:
      "A team's Sentry organization: issues and events, releases and deploys, projects and teams, alerts, cron monitors, replays and dashboards.",
    homepage: "https://sentry.io",
    documentation: "https://docs.sentry.io/api",
    ask: [
      {
        say: "Which unresolved issues in production have the most events this week?",
        operation: "list-organization-issues",
      },
      {
        say: "Resolve this issue.",
        operation: "update-organization-issue",
      },
      {
        say: "Mark release 1.4.2 as deployed to production.",
        operation: "create-organization-release-deploy",
      },
    ],
    limits: [
      "It cannot read or make auth tokens, project keys (DSNs), service hooks or the credentials of a data forwarder, a symbol source or an integration the team builds.",
      "A project's answer carries the project's security token: Sentry gives it in the project itself.",
      "It cannot upload files (source maps, debug files, build artifacts), which Sentry takes as multipart.",
      "Set `region` to `us` (`us.sentry.io`) or `de` (`de.sentry.io`) for your Sentry data region; self-hosted Sentry is not reached.",
      "It reaches only the organizations and scopes the token (Personal Token `sntryu_...`, Internal Integration, or Service Account) grants.",
    ],
    keySource: {
      url: "https://sentry.io/settings/account/api/auth-tokens/",
      steps: [
        "Open Account Settings > Developer Settings > Personal Tokens (not Organization Tokens, which only grant org:ci) and click Create New Token.",
        "Select the scopes your team needs (for example org:read, project:read, event:read, project:releases) and create the token.",
        "Copy the token (sntryu_...), pick your Sentry data region (US or EU / Germany), and save both here.",
      ],
    },
  },
  hosts: ["https://sentry.io"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "region",
        label: "Region",
        options: [
          { value: "us", label: "US (us.sentry.io)" },
          { value: "de", label: "EU / Germany (de.sentry.io)" },
        ],
      },
      {
        name: "key",
        label: "Personal auth token",
        placeholder: "sntryu_...",
      },
    ],
    inject: [
      { in: "host", value: "{region}" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  },
  failure,
  operations: operations(),
};
