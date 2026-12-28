import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { paged } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Pinterest: a team's Pinterest account and ads: pins and boards (create, update, save, delete), the account's analytics, catalogs and feeds, search, media uploads' records, and the ad accounts' campaigns, ad groups, ads, audiences, targeting and reports, through Pinterest's REST API (version 5) with the account's OAuth authorization. It acts as the member who authorized it, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Pinterest with a credential.
// Pinterest answers 401 for a token it does not honor, which the engine reads as a refused credential by default, and 403 for a scope the authorization lacks or a board the member cannot reach, which is not the connection's to mend. The deployer registers the app (OAUTH_PINTEREST_CLIENT_ID and OAUTH_PINTEREST_CLIENT_SECRET). A list names its next page in `bookmark`.

const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const bookmark = at(response.body, "bookmark");
    return typeof bookmark === "string" && bookmark !== ""
      ? { query: { ...input.query, bookmark } }
      : null;
  },
};

export const pinterest: ProviderDefinition = {
  name: "pinterest",
  meta: {
    title: "Pinterest",
    topics: ["social"],
    kind: "app",
    logo,
    summary:
      "A team's Pinterest: pins and boards, account analytics, catalogs, search, and ad accounts' campaigns, ad groups, ads and reports.",
    homepage: "https://www.pinterest.com",
    documentation: "https://developers.pinterest.com/docs/api/v5",
    ask: [
      {
        say: "Create a pin on the Launch board with this image and link.",
        operation: "pins-create",
      },
      {
        say: "How did our pins perform last month?",
        operation: "analytics-get-report",
      },
      {
        say: "Which ad campaigns are active, and what is their spend?",
        operation: "ad-accounts-list",
      },
    ],
    limits: [
      "Creating and changing ads spends the team's money and reaches real people.",
      "It cannot read or make the app's or a partner's tokens, or upload media, which takes a multipart body.",
      "It acts as the member who authorized it, within the scopes granted; ads need the ads scopes and an approved app.",
    ],
  },
  hosts: ["https://api.pinterest.com"],
  headers: { Accept: "application/json" },
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  auth: {
    oauth: {
      app: "pinterest",
      authorizeUrl: "https://www.pinterest.com/oauth/",
      tokenUrl: "https://api.pinterest.com/v5/oauth/token",
      scopes: [
        "user_accounts:read",
        "boards:read",
        "boards:write",
        "pins:read",
        "pins:write",
        "catalogs:read",
        "catalogs:write",
        "ads:read",
        "ads:write",
      ],
      clientAuth: "basic",
      pkce: false,
      account: {
        url: "https://api.pinterest.com/v5/user_account",
        subject: (account) => at(account, "username"),
        label: (account) => at(account, "username"),
        avatar: (account) => at(account, "profile_image"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: paged(generated, "bookmark", PAGES),
};
