import { at, type ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Reddit Ads: a team's Reddit Ads account: ad accounts and their businesses, campaigns, ad groups and ads (read, update), reports, custom and saved audiences, pixels and conversion events, catalogs and product sets, creative assets, structured posts, funding instruments and targeting options (interests, communities, geolocations, keywords), through the Reddit Ads API (version 3) with an authorization that a member grants in the browser. It spends the team's budget, so it is served only by the team's connection, and is never priced or routed.
//
// The operations are the provider's own API description (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What is left out
// is in generated/skipped.ts with the reason: what takes or gives a credential, since a call's
// request and response are stored, and what the provider says is on its way out.
//
// Written from the document: nothing here has been checked against Reddit Ads with a credential.
// Reddit answers 401 for a token it does not honor, which the engine reads as a refused credential by default, and 403 for a scope or an account the authorization does not cover, which is not the connection's to mend. Reddit turns away a request with no User-Agent of its own, so one is sent. The deployer registers the app (OAUTH_REDDIT_CLIENT_ID and OAUTH_REDDIT_CLIENT_SECRET).

export const redditads: ProviderDefinition = {
  name: "redditads",
  meta: {
    title: "Reddit Ads",
    topics: ["ads"],
    kind: "app",
    logo,
    summary:
      "A team's Reddit Ads: campaigns, ad groups and ads, reports, audiences, pixels and conversion events, catalogs and targeting options.",
    homepage: "https://ads.reddit.com",
    documentation: "https://ads-api.reddit.com/docs/v3/",
    ask: [
      { say: "Pause the retargeting campaign.", operation: "update-campaign" },
      {
        say: "How much did the ad account spend last week, per campaign?",
        operation: "get-report",
      },
      {
        say: "Which interests can I target for a developer tools ad?",
        operation: "list-interests",
      },
    ],
    limits: [
      "Activating a campaign, an ad group or an ad spends the team's money, and what was spent is not returned.",
      "It cannot create an ad group, an ad or a custom audience, whose bodies have two shapes that this provider does not describe.",
      "It cannot make or read the app's tokens.",
    ],
  },
  hosts: ["https://ads-api.reddit.com/api/v3"],
  headers: {
    Accept: "application/json",
    "User-Agent": "duang/1.0 (ads agent)",
  },
  failure: ({ response }) =>
    response.status === 403 ? "provider_rejected" : undefined,
  auth: {
    oauth: {
      app: "reddit",
      authorizeUrl: "https://www.reddit.com/api/v1/authorize",
      tokenUrl: "https://www.reddit.com/api/v1/access_token",
      scopes: ["identity", "adsread", "adsedit", "adsconversions"],
      // A refresh token comes only with a permanent authorization.
      authorizeParams: { duration: "permanent" },
      clientAuth: "basic",
      account: {
        url: "https://oauth.reddit.com/api/v1/me",
        params: { raw_json: "1" },
        subject: (account) => at(account, "id"),
        label: (account) => at(account, "name"),
        avatar: (account) => {
          const snoovatar = at(account, "snoovatar_img");
          if (typeof snoovatar === "string" && snoovatar.trim() !== "") {
            return snoovatar;
          }
          return at(account, "icon_img");
        },
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: operationsOf(generated),
};
