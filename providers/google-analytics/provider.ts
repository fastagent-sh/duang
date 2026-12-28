import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf } from "../input";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Google Analytics: how people use a team's own sites and apps, through Google's Google Analytics
// Data API (version 1beta), which runs reports on a GA4 property, and Google Analytics Admin API
// (version 1beta), which says which accounts, properties and data streams there are. It is the
// team's own account, reached by a member approving it at Google, so it is served only by the
// team's connection and is never priced or routed.
//
// The operations are Google's own discovery documents (see generate.ts), read as a team's import
// of them is. The connection asks only to read: what changes a property is left out, and is
// listed in generated/skipped.ts with the reason.
//
// Written from the documents: nothing here has been checked against Google with a credential.
// The deployer registers the app (OAUTH_GOOGLE_CLIENT_ID and OAUTH_GOOGLE_CLIENT_SECRET), with the
// Google Analytics Data API and the Google Analytics Admin API on in its project.

const READ = "https://www.googleapis.com/auth/analytics.readonly";
const DATA = "https://analyticsdata.googleapis.com";
const ADMIN = "https://analyticsadmin.googleapis.com";
/** In front of the paths of the Data API, as generate.ts wrote them, to tell them from the Admin API's. */
const DATA_PATH = "/data";

// A list's next page is the request with the `pageToken` the answer gives.
const LIST_PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const token = at(response.body, "nextPageToken");
    return typeof token === "string" && token !== ""
      ? { query: { ...input.query, pageToken: token } }
      : null;
  },
};

// A report is paged by rows: the next page starts after the rows given so far, until the
// `rowCount` of the whole report is reached. `offset` is an int64, which Google's JSON writes as
// a string.
const REPORT_PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const body = bodyOf(input);
    const rows = at(response.body, "rows");
    const total = at(response.body, "rowCount");
    const start =
      typeof body.offset === "string" && /^\d+$/.test(body.offset)
        ? Number(body.offset)
        : typeof body.offset === "number"
          ? body.offset
          : 0;
    return Array.isArray(rows) &&
      rows.length > 0 &&
      typeof total === "number" &&
      start + rows.length < total
      ? { body: { ...body, offset: String(start + rows.length) } }
      : null;
  },
};

const operations: OperationDefinition[] = operationsOf(generated).map(
  (operation, index) => {
    const one = generated[index];
    const reports = operation.request.path.startsWith(DATA_PATH);
    const scoped: OperationDefinition = {
      ...operation,
      scopes: [READ],
      request: reports
        ? {
            ...operation.request,
            baseUrl: DATA,
            path: operation.request.path.slice(DATA_PATH.length),
          }
        : { ...operation.request, baseUrl: ADMIN },
    };
    if (operation.name === "run-report")
      return { ...scoped, pagination: REPORT_PAGES };
    return one?.method === "GET" && one.fields.pageToken !== undefined
      ? { ...scoped, pagination: LIST_PAGES }
      : scoped;
  },
);

export const googleAnalytics: ProviderDefinition = {
  name: "google-analytics",
  meta: {
    title: "Google Analytics",
    topics: ["analytics", "seo"],
    kind: "app",
    logo,
    summary:
      "How people use a team's sites and apps: GA4 reports on traffic, sources, pages and conversions, and the accounts and properties behind them.",
    homepage: "https://analytics.google.com",
    documentation: "https://developers.google.com/analytics",
    ask: [
      {
        say: "Which channels brought the most sessions to our site in the last 28 days?",
        operation: "run-report",
      },
      {
        say: "How many people are on our site right now, and from which countries?",
        operation: "run-realtime-report",
      },
      {
        say: "Which Google Analytics properties can I see?",
        operation: "account-summaries.list",
      },
    ],
    limits: [
      "It reads only: it cannot create or change a property, a data stream, a custom dimension or a key event.",
      "It reports on GA4 properties, not on Universal Analytics ones, which Google has shut down.",
      "A report names a property by its number, which `account-summaries.list` gives with each property's name.",
      "Reports are subject to the quotas of the Google project the deployer registered and of each property, and a report with many dimensions may be sampled or thresholded by Google.",
    ],
  },
  hosts: [DATA, ADMIN],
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
  // not make (a property it cannot see, an API that is off in the project). Only the first is the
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
