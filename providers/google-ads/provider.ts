import {
  at,
  filled,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf, parameters } from "../input";
import { logo } from "./logo";

// Google Ads: how a team's ad accounts do, through the Google Ads API (REST, version 26): reading
// campaigns, ad groups, ads, keywords, budgets and their performance with Google Ads Query
// Language, and researching keywords. It is the team's own account, reached by a member approving
// it at Google, so it is served only by the team's connection and is never priced or routed.
//
// It reads only. The API changes an account through one mutate call per kind of resource, which
// spends money, and none is offered.
//
// Google retired developer tokens for the Google Ads API on 2026-09-09 and moved access levels
// (test, explorer, basic, standard) and quotas onto the Google Cloud project itself. Requests
// carry only the member's OAuth bearer token.
//
// Written from Google's reference (developers.google.com/google-ads/api/rest/reference/rest),
// not from recorded responses: nothing here has been checked against Google with a credential.
// The deployer registers the app (OAUTH_GOOGLE_CLIENT_ID and OAUTH_GOOGLE_CLIENT_SECRET), with the
// Google Ads API enabled and its access level configured in its Google Cloud project.

const ADWORDS = "https://www.googleapis.com/auth/adwords";
const VERSION = "/v26";
const CUSTOMER_ID = {
  type: "string",
  pattern: "^\\d{10}$",
  description:
    "The ten digits of the Google Ads account, without dashes: `123-456-7890` is `1234567890`. `google-ads/list-accessible-customers` lists those the connected account can reach.",
} as const;
const LOGIN_CUSTOMER_ID = {
  type: "string",
  pattern: "^\\d{10}$",
  description:
    "The ten digits of the manager account the connected account reaches `customerId` through, without dashes. Required when it is a client account of a manager and the connected account is not a user of it itself.",
} as const;
const GEO_TARGETS = {
  type: "array",
  items: { type: "string", pattern: "^geoTargetConstants/\\d+$" },
  maxItems: 10,
  description:
    "The locations to target, as `geoTargetConstants/2840` (the United States). `google-ads/suggest-geo-target-constants` finds one by name. Left out, it is all locations.",
} as const;
const LANGUAGE = {
  type: "string",
  pattern: "^languageConstants/\\d+$",
  description:
    "The language, as `languageConstants/1000` (English). Left out, it is all languages.",
} as const;
const NETWORK = {
  enum: ["GOOGLE_SEARCH", "GOOGLE_SEARCH_AND_PARTNERS"],
  description:
    "Where the keywords are targeted. Left out, it is Google Search and its partners.",
} as const;

// A page of a search is the request with the `pageToken` the answer gives, in the body.
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const token = at(response.body, "nextPageToken");
    return typeof token === "string" && token !== ""
      ? { body: { ...bodyOf(input), pageToken: token } }
      : null;
  },
};

const listAccessibleCustomers: OperationDefinition = {
  name: "list-accessible-customers",
  meta: {
    summary:
      "The Google Ads accounts the connected account can reach directly.",
    description:
      "Lists the resource names (`customers/1234567890`) of the accounts the connected account is a user of. A client account of a manager account it is a user of is not listed: it is found by querying `customer_client` of the manager with `google-ads/search`, giving the manager as `login-customer-id`.",
  },
  examples: [{ input: {} }],
  effect: "read",
  scopes: [ADWORDS],
  output: {
    type: "object",
    properties: { resourceNames: { type: "array", items: { type: "string" } } },
  },
  request: {
    method: "GET",
    path: `${VERSION}/customers:listAccessibleCustomers`,
  },
};

const search: OperationDefinition = {
  name: "search",
  meta: {
    summary:
      "Rows of an account's campaigns, ad groups, ads, keywords or other reports, by a Google Ads Query Language query.",
    description:
      "Runs a query of Google Ads Query Language (`SELECT fields FROM resource WHERE conditions ORDER BY field LIMIT n`) against an account, such as `SELECT campaign.name, metrics.clicks, metrics.impressions, metrics.cost_micros FROM campaign WHERE segments.date DURING LAST_30_DAYS ORDER BY metrics.clicks DESC LIMIT 10`. Each row of `results` has the resources and fields selected. Money is in micros: `cost_micros` 1,000,000 is one unit of the account's currency. `google-ads/fields-search` tells which fields exist and can be selected together. The `next_page` of the answer is the request for the next page.",
    notes: [
      "Metrics of the last day or two may still change.",
      "A query that selects a metric returns only the rows that have something to report, unless the resource is asked for with its segments.",
    ],
  },
  examples: [
    {
      input: {
        path: { customerId: "1234567890" },
        body: {
          query:
            "SELECT campaign.name, campaign.status, metrics.clicks, metrics.impressions, metrics.cost_micros FROM campaign WHERE segments.date DURING LAST_30_DAYS ORDER BY metrics.clicks DESC LIMIT 10",
        },
      },
    },
  ],
  effect: "read",
  scopes: [ADWORDS],
  input: parameters({
    path: { customerId: CUSTOMER_ID },
    headers: { "login-customer-id": LOGIN_CUSTOMER_ID },
    body: {
      type: "object",
      properties: {
        query: {
          type: "string",
          minLength: 1,
          description:
            "A query of Google Ads Query Language, whose `FROM` is one resource, such as `campaign`, `ad_group`, `ad_group_ad`, `keyword_view`, `search_term_view`, `customer`, `customer_client` or `campaign_budget`.",
        },
        pageToken: { type: "string" },
        searchSettings: {
          type: "object",
          properties: {
            returnSummaryRow: { type: "boolean" },
            returnTotalResultsCount: { type: "boolean" },
          },
          additionalProperties: false,
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  }),
  // Google leaves `results` out when nothing matched, and a query is free.
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "results")),
  },
  pagination: PAGES,
  output: {
    type: "object",
    properties: {
      results: { type: "array", items: { type: "object" } },
      nextPageToken: { type: "string" },
      fieldMask: { type: "string" },
    },
  },
  request: {
    method: "POST",
    path: `${VERSION}/customers/{customerId}/googleAds:search`,
  },
};

const fieldsSearch: OperationDefinition = {
  name: "fields-search",
  meta: {
    summary:
      "The fields that Google Ads Query Language can select, filter and sort by.",
    description:
      "Searches the fields of the query language with a query of its own, such as `SELECT name, category, selectable, filterable, sortable, data_type WHERE name LIKE 'campaign.%'`. A field is a resource (`campaign`), an attribute (`campaign.name`), a segment (`segments.date`) or a metric (`metrics.clicks`); `selectable_with` says which others can be selected in the same query.",
  },
  examples: [
    {
      input: {
        body: {
          query:
            "SELECT name, category, data_type, selectable, filterable, sortable WHERE name LIKE 'campaign.%'",
        },
      },
    },
  ],
  effect: "read",
  scopes: [ADWORDS],
  input: parameters({
    body: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1 },
        pageToken: { type: "string" },
        pageSize: { type: "integer", minimum: 1 },
      },
      required: ["query"],
      additionalProperties: false,
    },
  }),
  pagination: PAGES,
  output: {
    type: "object",
    properties: {
      results: { type: "array", items: { type: "object" } },
      nextPageToken: { type: "string" },
    },
  },
  request: { method: "POST", path: `${VERSION}/googleAdsFields:search` },
};

const fieldsGet: OperationDefinition = {
  name: "fields-get",
  meta: {
    summary:
      "One field of Google Ads Query Language, and what it can be used with.",
    description:
      "Describes one field by its name, such as `metrics.clicks`: its category, its data type, whether it can be selected, filtered or sorted by, and the fields it can be selected together with.",
  },
  examples: [{ input: { path: { field: "metrics.clicks" } } }],
  effect: "read",
  scopes: [ADWORDS],
  input: parameters({
    path: {
      field: {
        type: "string",
        minLength: 1,
        description:
          "The field's name, such as `campaign.name` or `metrics.clicks`.",
      },
    },
  }),
  output: { type: "object", properties: { name: { type: "string" } } },
  request: { method: "GET", path: `${VERSION}/googleAdsFields/{field}` },
};

const keywordIdeas: OperationDefinition = {
  name: "generate-keyword-ideas",
  meta: {
    summary:
      "Keyword ideas for a seed of keywords, a page or a site, with their search volume and competition.",
    description:
      "Gives keywords related to a seed, as Keyword Planner does: from `keywordSeed` (up to 20 keywords), from `urlSeed` (a page) or from `siteSeed` (a whole site), or from a keyword and a page together as `keywordAndUrlSeed`. Each idea has `keywordIdeaMetrics`: the average monthly searches, the competition and the range of bids. `geoTargetConstants` and `language` narrow where and in which language. The `next_page` of the answer is the request for the next page.",
  },
  examples: [
    {
      input: {
        path: { customerId: "1234567890" },
        body: {
          keywordSeed: { keywords: ["running shoes"] },
          geoTargetConstants: ["geoTargetConstants/2840"],
          language: "languageConstants/1000",
        },
      },
    },
  ],
  effect: "read",
  scopes: [ADWORDS],
  input: parameters({
    path: { customerId: CUSTOMER_ID },
    headers: { "login-customer-id": LOGIN_CUSTOMER_ID },
    body: {
      type: "object",
      properties: {
        keywordSeed: {
          type: "object",
          properties: {
            keywords: {
              type: "array",
              items: { type: "string", minLength: 1 },
              minItems: 1,
              maxItems: 20,
            },
          },
          required: ["keywords"],
          additionalProperties: false,
        },
        urlSeed: {
          type: "object",
          properties: { url: { type: "string", minLength: 1 } },
          required: ["url"],
          additionalProperties: false,
        },
        siteSeed: {
          type: "object",
          properties: { site: { type: "string", minLength: 1 } },
          required: ["site"],
          additionalProperties: false,
        },
        keywordAndUrlSeed: {
          type: "object",
          properties: {
            keywords: {
              type: "array",
              items: { type: "string", minLength: 1 },
              minItems: 1,
              maxItems: 20,
            },
            url: { type: "string", minLength: 1 },
          },
          required: ["keywords", "url"],
          additionalProperties: false,
        },
        geoTargetConstants: GEO_TARGETS,
        language: LANGUAGE,
        keywordPlanNetwork: NETWORK,
        includeAdultKeywords: { type: "boolean" },
        pageSize: { type: "integer", minimum: 1, maximum: 10000 },
        pageToken: { type: "string" },
      },
      additionalProperties: false,
    },
  }),
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "results")),
  },
  pagination: PAGES,
  output: {
    type: "object",
    properties: {
      results: { type: "array", items: { type: "object" } },
      nextPageToken: { type: "string" },
    },
  },
  request: {
    method: "POST",
    path: `${VERSION}/customers/{customerId}:generateKeywordIdeas`,
  },
};

const keywordMetrics: OperationDefinition = {
  name: "generate-keyword-historical-metrics",
  meta: {
    summary:
      "Search volume, competition and bids over the past months for keywords that are given.",
    description:
      "Gives, for each of up to 10,000 `keywords`, what Keyword Planner knows of it: the average monthly searches and the searches of each past month, the competition and the range of bids. `geoTargetConstants` and `language` narrow where and in which language. Google merges keywords that are near duplicates, so there may be fewer results than keywords.",
  },
  examples: [
    {
      input: {
        path: { customerId: "1234567890" },
        body: {
          keywords: ["running shoes", "trail running shoes"],
          geoTargetConstants: ["geoTargetConstants/2840"],
          language: "languageConstants/1000",
        },
      },
    },
  ],
  effect: "read",
  scopes: [ADWORDS],
  input: parameters({
    path: { customerId: CUSTOMER_ID },
    headers: { "login-customer-id": LOGIN_CUSTOMER_ID },
    body: {
      type: "object",
      properties: {
        keywords: {
          type: "array",
          items: { type: "string", minLength: 1 },
          minItems: 1,
          maxItems: 10000,
        },
        geoTargetConstants: GEO_TARGETS,
        language: LANGUAGE,
        keywordPlanNetwork: NETWORK,
        includeAdultKeywords: { type: "boolean" },
      },
      required: ["keywords"],
      additionalProperties: false,
    },
  }),
  noResult: {
    when: ({ response }) =>
      response.status === 200 && !filled(at(response.body, "results")),
  },
  output: {
    type: "object",
    properties: { results: { type: "array", items: { type: "object" } } },
  },
  request: {
    method: "POST",
    path: `${VERSION}/customers/{customerId}:generateKeywordHistoricalMetrics`,
  },
};

const suggestGeoTargets: OperationDefinition = {
  name: "suggest-geo-target-constants",
  meta: {
    summary: "The Google Ads location ids for place names.",
    description:
      "Finds the geo target constants, such as `geoTargetConstants/2840` for the United States, that match `locationNames`, which the targeting of other operations takes. `countryCode` restricts them to a country, and `locale` is the language their names are given in.",
  },
  examples: [
    {
      input: {
        body: {
          locale: "en",
          countryCode: "US",
          locationNames: { names: ["Austin"] },
        },
      },
    },
  ],
  effect: "read",
  scopes: [ADWORDS],
  input: parameters({
    body: {
      type: "object",
      properties: {
        locale: { type: "string", minLength: 2 },
        countryCode: { type: "string", minLength: 2, maxLength: 2 },
        locationNames: {
          type: "object",
          properties: {
            names: {
              type: "array",
              items: { type: "string", minLength: 1 },
              minItems: 1,
              maxItems: 25,
            },
          },
          required: ["names"],
          additionalProperties: false,
        },
      },
      required: ["locationNames"],
      additionalProperties: false,
    },
  }),
  output: {
    type: "object",
    properties: {
      geoTargetConstantSuggestions: {
        type: "array",
        items: { type: "object" },
      },
    },
  },
  request: { method: "POST", path: `${VERSION}/geoTargetConstants:suggest` },
};

export const googleAds: ProviderDefinition = {
  name: "google-ads",
  meta: {
    title: "Google Ads",
    topics: ["ads"],
    kind: "app",
    logo,
    summary:
      "How a team's Google Ads accounts do: campaigns, ad groups, ads, keywords, spend and results by query, and keyword research.",
    homepage: "https://ads.google.com",
    documentation: "https://developers.google.com/google-ads/api/docs/start",
    ask: [
      {
        say: "Which campaigns spent the most last month, and what did they get for it?",
        operation: "search",
      },
      {
        say: "Which search terms brought clicks to our ads in the last 30 days?",
        operation: "search",
      },
      {
        say: "Give me keyword ideas for running shoes, with their monthly searches.",
        operation: "generate-keyword-ideas",
      },
    ],
    limits: [
      "It reads only: it cannot create, pause, edit or remove a campaign, ad, keyword or budget, or change a bid.",
      "A query names one account, by its ten digits. A client account of a manager account needs the manager's ten digits as `login-customer-id`.",
      "What accounts it can read depends on the Google Ads API access level of the Google Cloud project the deployer registered: test access reads only test accounts.",
      "Amounts of money are in micros: 1,000,000 is one unit of the account's currency.",
      "Every call spends the daily operations of the Google Cloud project the deployer registered, which Google limits.",
    ],
  },
  hosts: ["https://googleads.googleapis.com"],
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
        ADWORDS,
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
  // not make (an account it is not a user of, a Google Cloud project without the access level for
  // it). Only the first is the connection's to mend.
  failure: ({ response }) => {
    if (response.status !== 403) return undefined;
    return at(response.body, "error", "details", 0, "reason") ===
      "ACCESS_TOKEN_SCOPE_INSUFFICIENT"
      ? "missing_scopes"
      : "provider_rejected";
  },
  operations: [
    listAccessibleCustomers,
    search,
    fieldsSearch,
    fieldsGet,
    keywordIdeas,
    keywordMetrics,
    suggestGeoTargets,
  ],
};
