import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Google Tag Manager: the tags, triggers and variables of a team's own containers, through
// Google's Tag Manager API (version 2). It is the team's own account, reached by a member
// approving it at Google, so it is served only by the team's connection and is never priced or
// routed.
//
// The operations are Google's own discovery document (see generate.ts), read as a team's import of
// it is. The connection asks only to read (`tagmanager.readonly`, which Google does not hold to a
// review): what changes a container, publishes a version or manages who may use an account is left
// out, and is listed in generated/skipped.ts with the reason.
//
// Written from the document: nothing here has been checked against Google with a credential.
// The deployer registers the app (OAUTH_GOOGLE_CLIENT_ID and OAUTH_GOOGLE_CLIENT_SECRET), with the
// Tag Manager API on in its project.

const READ = "https://www.googleapis.com/auth/tagmanager.readonly";

// A list's next page is the request with the `pageToken` the answer gives.
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const token = at(response.body, "nextPageToken");
    return typeof token === "string" && token !== ""
      ? { query: { ...input.query, pageToken: token } }
      : null;
  },
};

const operations: OperationDefinition[] = operationsOf(generated).map(
  (operation, index) => {
    const one = generated[index];
    const scoped: OperationDefinition = { ...operation, scopes: [READ] };
    return one?.method === "GET" && one.fields.pageToken !== undefined
      ? { ...scoped, pagination: PAGES }
      : scoped;
  },
);

export const googleTagManager: ProviderDefinition = {
  name: "google-tag-manager",
  meta: {
    title: "Google Tag Manager",
    topics: ["analytics"],
    kind: "app",
    logo,
    summary:
      "A team's Tag Manager containers: their tags, triggers, variables, versions and environments, for checking how tracking is set up.",
    homepage: "https://tagmanager.google.com",
    documentation:
      "https://developers.google.com/tag-platform/tag-manager/api/v2",
    ask: [
      {
        say: "Which tags fire on every page of our website container?",
        operation: "containers.workspaces.tags.list",
      },
      {
        say: "Is the Google Analytics tag in the live version of our container?",
        operation: "containers.versions.live",
      },
      {
        say: "Which Tag Manager containers does our account have?",
        operation: "containers.list",
      },
    ],
    limits: [
      "It reads only: it cannot create, change, delete or publish a tag, trigger, variable or version.",
      "It cannot read who may use an account, which needs a scope for managing users.",
      "A tag's settings are what its owner put in the container, and may hold values such as an API secret of a tracking tool, which come back as they are.",
      "A call spends the quota of the Google project the deployer registered, which Tag Manager keeps low.",
    ],
  },
  hosts: ["https://tagmanager.googleapis.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    oauth: {
      app: "google",
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      // The email scope in full: Google names what it granted that way, and a connection is
      // checked against what was granted.
      scopes: [
        "openid",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/userinfo.profile",
        READ,
      ],
      // A refresh token comes only with offline access, and only on a consent screen that was
      // shown, which a member who approved before would otherwise skip.
      authorizeParams: { access_type: "offline", prompt: "consent" },
      account: {
        subject: (account) => at(account, "sub"),
        label: (account) => at(account, "email"),
        avatar: (account) => at(account, "picture"),
      },
    },
  },
  // Google answers 403 both when the token lacks a scope and when the call is one the account may
  // not make (a container it cannot see, an API that is off in the project). Only the first is the
  // connection's to mend.
  failure: ({ response }) => {
    if (response.status !== 403) return undefined;
    return at(response.body, "error", "details", 0, "reason") ===
      "ACCESS_TOKEN_SCOPE_INSUFFICIENT" ||
      at(response.body, "error", "errors", 0, "reason") ===
        "insufficientPermissions"
      ? "missing_scopes"
      : "provider_rejected";
  },
  operations,
};
