import { at, type ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";
import { X_USAGE } from "./usage";
import { additionalWrites } from "./writes";

// X: a team's X (Twitter) account through X's official API (version 2): posting, deleting, liking and reposting, replies and quotes, searching and counting posts, timelines and mentions, users and their followers, lists, bookmarks, direct messages, Spaces and trends, with either the account's OAuth 2.0 authorization (to act as the account) or an app-only bearer token (to read public data). It is the team's own developer account, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against X with a credential.
// X answers 401 for a token it does not honor, which the engine reads as a refused credential by default; 403 for a call the access level or the scopes do not allow (a post the app may not make, a project the app is not in), which is not the connection's to mend; and 429 for its own rate limits. The deployer registers the app (OAUTH_X_CLIENT_ID and OAUTH_X_CLIENT_SECRET).

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 403 ? "provider_rejected" : undefined;

export const x: ProviderDefinition = {
  name: "x",
  meta: {
    title: "X",
    topics: ["social"],
    kind: "app",
    logo,
    summary:
      "A team's X account: posting, liking, reposting, searching posts, timelines, users and followers, lists, bookmarks and direct messages.",
    homepage: "https://x.com",
    documentation: "https://docs.x.com/x-api",
    ask: [
      {
        say: "Post this announcement on our X account.",
        operation: "create-posts",
      },
      {
        say: "What are people saying about our launch? Search recent posts for it.",
        operation: "search-posts-recent",
      },
      {
        say: "Who follows our account, and who are the newest followers?",
        operation: "get-users-followers",
      },
    ],
    limits: [
      "A post is public at once; deleting it does not unsee it.",
      "What it can do depends on the access tier of the developer account: reading and searching posts at volume, and posting, are metered or limited by X.",
      "With an app-only bearer token it only reads public data; acting as the account takes the OAuth authorization.",
      "It cannot make or read tokens or webhooks' secrets, or open streams, which stay open.",
    ],
    keySource: {
      url: "https://developer.x.com/en/portal/dashboard",
      steps: [
        "Open the developer portal and the project's app, then Keys and tokens.",
        "Generate the Bearer Token, for reading public data.",
        "To act as the account, connect through the OAuth sign-in instead of pasting a token.",
      ],
    },
  },
  hosts: ["https://api.x.com"],
  headers: { Accept: "application/json" },
  failure,
  auth: {
    oauth: {
      app: "x",
      authorizeUrl: "https://x.com/i/oauth2/authorize",
      tokenUrl: "https://api.x.com/2/oauth2/token",
      scopes: [
        "tweet.read",
        "tweet.write",
        "users.read",
        "follows.read",
        "follows.write",
        "like.read",
        "like.write",
        "bookmark.read",
        "bookmark.write",
        "list.read",
        "list.write",
        "dm.read",
        "dm.write",
        "mute.read",
        "mute.write",
        "offline.access",
      ],
      clientAuth: "basic",
      account: {
        url: "https://api.x.com/2/users/me",
        params: { "user.fields": "profile_image_url" },
        subject: (account) => at(at(account, "data"), "id"),
        label: (account) => at(at(account, "data"), "username"),
        avatar: (account) => at(at(account, "data"), "profile_image_url"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: operationsOf([...generated, ...additionalWrites]).map(
    (operation) => {
      const usage = X_USAGE[operation.name];
      return usage === undefined ? operation : { ...operation, usage };
    },
  ),
};
