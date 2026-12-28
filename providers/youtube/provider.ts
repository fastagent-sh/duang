import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// YouTube: a team's YouTube channel, through Google's YouTube Data API (version 3) and YouTube Analytics API (version 2): videos and their statistics, playlists, comments and their moderation, subscriptions, channel sections and branding, live broadcasts and their chat, searching YouTube, and the channel's reports. It is the team's own account, reached by a member approving it at Google, so it is served only by the team's connection and is never priced or routed.
//
// The operations are Google's own discovery documents (see generate.ts), read as a team's import
// of them is: each operation takes the document's parameters under their own names. What is left
// out is in generated/skipped.ts with the reason: what uploads or downloads a file or is a stream
// kept open, what holds a live stream's key, and the channel memberships.
//
// Written from the documents: nothing here has been checked against YouTube with a credential.
// Google answers 403 both when the token lacks a scope and when the call is one the account may
// not make (a quota that is spent, comments that are off, a channel the account does not own).
// Only the first is the connection's to mend. The deployer registers the app (OAUTH_GOOGLE_CLIENT_ID
// and OAUTH_GOOGLE_CLIENT_SECRET), with the YouTube Data API and the YouTube Analytics API on in its project.

const MANAGE = "https://www.googleapis.com/auth/youtube.force-ssl";
const REPORTS = "https://www.googleapis.com/auth/yt-analytics.readonly";
const ANALYTICS = "https://youtubeanalytics.googleapis.com";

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
    const analytics = operation.request.path.startsWith("/v2/");
    const scoped: OperationDefinition = {
      ...operation,
      scopes: [analytics ? REPORTS : MANAGE],
      request: analytics
        ? { ...operation.request, baseUrl: ANALYTICS }
        : operation.request,
    };
    return one?.method === "GET" && one.fields.pageToken !== undefined
      ? { ...scoped, pagination: PAGES }
      : scoped;
  },
);

export const youtube: ProviderDefinition = {
  name: "youtube",
  meta: {
    title: "YouTube",
    topics: ["social", "content"],
    kind: "app",
    logo,
    summary:
      "A team's YouTube channel: videos and their statistics, playlists, comments, subscriptions, live broadcasts, search and channel reports.",
    homepage: "https://www.youtube.com",
    documentation: "https://developers.google.com/youtube/v3",
    ask: [
      {
        say: "Which of our videos got the most views in the last 28 days?",
        operation: "analytics-reports.query",
      },
      {
        say: "Show the newest comments on our latest video.",
        operation: "comment-threads.list",
      },
      {
        say: "Add our new video to the Tutorials playlist.",
        operation: "playlist-items.insert",
      },
    ],
    limits: [
      "It cannot upload a video, a thumbnail, a banner, a watermark or captions, or download captions: the engine sends JSON, not files.",
      "It cannot read or make a live stream's key, so it manages broadcasts but not the stream they are bound to.",
      "It does not call the channel memberships or the revenue reports, which take scopes that it does not ask for.",
      "Every call spends the daily quota of the Google project the deployer registered, and a search spends far more than a read.",
      "Deleting a video, a comment or a playlist cannot be undone, and a comment or a reply is public at once.",
    ],
  },
  hosts: ["https://youtube.googleapis.com", ANALYTICS],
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
        MANAGE,
        REPORTS,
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
