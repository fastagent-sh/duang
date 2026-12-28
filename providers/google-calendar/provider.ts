import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Google Calendar: a member's calendars and their events, through Google's Calendar API (version
// 3): looking at what is on, when people are free, and creating, changing and cancelling events.
// It is the member's own account, reached by approving it at Google, so it is served only by the
// team's connection and is never priced or routed.
//
// The operations are Google's own discovery document (see generate.ts), read as a team's import of
// it is. What shares a calendar, or creates, changes or deletes a calendar, is left out, and is
// listed in generated/skipped.ts with the reason.
//
// Written from the document: nothing here has been checked against Google with a credential.
// The deployer registers the app (OAUTH_GOOGLE_CLIENT_ID and OAUTH_GOOGLE_CLIENT_SECRET), with the
// Google Calendar API on in its project.

// Two scopes: one to read calendars and their events, one to read and change events. Neither
// covers the other, so each operation names the one it needs.
const READ = "https://www.googleapis.com/auth/calendar.readonly";
const EVENTS = "https://www.googleapis.com/auth/calendar.events";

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
    const scoped: OperationDefinition = {
      ...operation,
      scopes: [operation.effect === "read" ? READ : EVENTS],
    };
    return one?.method === "GET" && one.fields.pageToken !== undefined
      ? { ...scoped, pagination: PAGES }
      : scoped;
  },
);

export const googleCalendar: ProviderDefinition = {
  name: "google-calendar",
  meta: {
    title: "Google Calendar",
    topics: ["productivity"],
    kind: "app",
    logo,
    summary:
      "A member's Google Calendar: what is on, when people are free, and creating, changing and cancelling events.",
    homepage: "https://calendar.google.com",
    documentation: "https://developers.google.com/workspace/calendar",
    ask: [
      {
        say: "What is on my calendar next week?",
        operation: "events.list",
      },
      {
        say: "Find a free 30 minutes with Sam on Thursday and invite them.",
        operation: "freebusy.query",
      },
      {
        say: "Move tomorrow's design review to 3pm.",
        operation: "events.patch",
      },
    ],
    limits: [
      "It cannot share a calendar, or create, rename or delete one; it works with the events in the calendars the account has.",
      "An event with guests emails them when `sendUpdates` says so, and a guest sees an invitation at once: it cannot be recalled.",
      "Deleting an event cannot be undone through the API.",
      "An event with a video call carries the call's dial-in PIN or password, as Google gives them to every guest.",
      "It cannot watch for changes, which Google sends to a web address.",
    ],
  },
  hosts: ["https://www.googleapis.com/calendar/v3"],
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
        EVENTS,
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
  // not make (a calendar it cannot change, a quota that is spent). Only the first is the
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
