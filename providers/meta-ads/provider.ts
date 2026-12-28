import {
  at,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// Meta Marketing API (Graph API v22.0): a team's Facebook & Instagram ad accounts connected via a
// scoped System User access token (`Authorization: Bearer {accessToken}`). Covers ad account
// listing, insights/reporting across accounts/campaigns/ad sets/ads, campaign/ad set/ad status &
// budget updates, creatives, and custom audiences. Excludes billing/funding source mutations,
// Business Manager user/token management, and permanent deletions.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  const code = at(response.body, "error", "code");
  // Code 190 = invalid/expired OAuth access token.
  if (response.status === 401 || code === 190) return "credential_refused";
  // Codes 4, 17, 32, 613, 80004 = Meta Marketing API rate limits.
  if (
    response.status === 429 ||
    code === 4 ||
    code === 17 ||
    code === 32 ||
    code === 613 ||
    code === 80004
  ) {
    return "rate_limited";
  }
  if (response.status === 403 || code === 10 || code === 200) {
    return "provider_rejected";
  }
  return undefined;
};

const GRAPH_PAGINATION: PaginationDefinition = {
  next: ({ input, response }) => {
    const nextUrl = at(response.body, "paging", "next");
    const after = at(response.body, "paging", "cursors", "after");
    if (
      typeof nextUrl !== "string" ||
      nextUrl === "" ||
      typeof after !== "string" ||
      after === ""
    ) {
      return null;
    }
    return {
      query: { ...input.query, after },
    };
  },
};

const ACCOUNT_PATH = {
  type: "object",
  required: ["account_id"],
  properties: {
    account_id: {
      type: "string",
      pattern: "^act_\\d+$",
      description: "Ad account ID prefixed with `act_` (e.g. `act_123456789`).",
    },
  },
  additionalProperties: false,
} as const;

const LIST_QUERY = {
  type: "object",
  properties: {
    fields: { type: "string" },
    effective_status: { type: "string" },
    limit: { type: "integer", minimum: 1, maximum: 500 },
    after: { type: "string" },
  },
} as const;

const operations: readonly OperationDefinition[] = [
  // ── Accounts & Insights ───────────────────────────────────────────────
  {
    name: "list-ad-accounts",
    meta: {
      group: "Accounts & Insights",
      summary: "List Meta ad accounts accessible to the connected token.",
      description:
        "Returns ad accounts (`id` in `act_<digits>` format, `name`, `account_status`, `currency`, `timezone_name`, `amount_spent`).",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            fields: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 200 },
            after: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/me/adaccounts" },
    pagination: GRAPH_PAGINATION,
    examples: [
      {
        input: {
          query: {
            fields: "id,name,account_status,currency,amount_spent",
            limit: 25,
          },
        },
      },
    ],
  },
  {
    name: "get-object",
    meta: {
      group: "Accounts & Insights",
      summary:
        "Get details and status of a Meta ad account, campaign, ad set, or ad by ID.",
      description:
        "Retrieves requested `fields` for any Meta Marketing object (`act_<digits>` ad account, campaign ID, ad set ID, or ad ID).",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["object_id"],
          properties: { object_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: { fields: { type: "string" } },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{object_id}" },
    examples: [
      {
        input: {
          path: { object_id: "act_123456789" },
          query: { fields: "id,name,currency,spend_cap,amount_spent" },
        },
      },
    ],
  },
  {
    name: "update-object",
    meta: {
      group: "Campaigns",
      summary:
        "Pause, resume, rename, or adjust budget on a Meta campaign, ad set, or ad.",
      description:
        "Updates `status` (`ACTIVE` or `PAUSED`), `name`, `daily_budget`, `lifetime_budget` (in account minor currency units, e.g. cents), or `bid_amount` on an existing campaign, ad set, or ad ID.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["path", "body"],
      properties: {
        path: {
          type: "object",
          required: ["object_id"],
          properties: { object_id: { type: "string", pattern: "^\\d+$" } },
          additionalProperties: false,
        },
        body: {
          type: "object",
          properties: {
            name: { type: "string" },
            status: { type: "string", enum: ["ACTIVE", "PAUSED"] },
            daily_budget: { type: "integer", minimum: 100 },
            lifetime_budget: { type: "integer", minimum: 100 },
            bid_amount: { type: "integer", minimum: 1 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/{object_id}" },
    examples: [
      {
        input: {
          path: { object_id: "120210000000001" },
          body: { status: "PAUSED" },
        },
      },
    ],
  },
  {
    name: "get-insights",
    meta: {
      group: "Accounts & Insights",
      summary:
        "Pull spend, impressions, clicks, CPA, and ROAS metrics for an ad account, campaign, ad set, or ad.",
      description:
        "Queries the Meta Marketing Insights edge on `object_id` (an `act_<id>`, campaign ID, ad set ID, or ad ID). Filter by `date_preset` (e.g. `last_7d`, `last_30d`, `this_month`) or `time_range` JSON, and slice by `level` (`account`, `campaign`, `adset`, `ad`) and `breakdowns`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: {
        path: {
          type: "object",
          required: ["object_id"],
          properties: { object_id: { type: "string", minLength: 1 } },
          additionalProperties: false,
        },
        query: {
          type: "object",
          properties: {
            fields: { type: "string" },
            date_preset: { type: "string" },
            time_range: { type: "string" },
            time_increment: { type: "string" },
            level: {
              type: "string",
              enum: ["account", "campaign", "adset", "ad"],
            },
            breakdowns: { type: "string" },
            filtering: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 500 },
            after: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{object_id}/insights" },
    pagination: GRAPH_PAGINATION,
    examples: [
      {
        input: {
          path: { object_id: "act_123456789" },
          query: {
            level: "campaign",
            date_preset: "last_7d",
            fields:
              "campaign_id,campaign_name,spend,impressions,clicks,ctr,cpc,actions",
          },
        },
      },
    ],
  },

  // ── Campaigns ─────────────────────────────────────────────────────────
  {
    name: "list-campaigns",
    meta: {
      group: "Campaigns",
      summary: "List campaigns in a Meta ad account.",
      description:
        "Returns campaigns with ID, name, objective, status, daily/lifetime budget, and start/stop times.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ACCOUNT_PATH, query: LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{account_id}/campaigns" },
    pagination: GRAPH_PAGINATION,
    examples: [
      {
        input: {
          path: { account_id: "act_123456789" },
          query: {
            fields: "id,name,objective,status,effective_status,daily_budget",
            limit: 50,
          },
        },
      },
    ],
  },
  // ── Ad Sets ───────────────────────────────────────────────────────────
  {
    name: "list-adsets",
    meta: {
      group: "Ad Sets",
      summary: "List ad sets in a Meta ad account.",
      description:
        "Returns ad sets with targeting, optimization goal, billing event, budget, schedule, and effective status.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ACCOUNT_PATH, query: LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{account_id}/adsets" },
    pagination: GRAPH_PAGINATION,
    examples: [
      {
        input: {
          path: { account_id: "act_123456789" },
          query: {
            fields: "id,name,campaign_id,status,daily_budget,optimization_goal",
            limit: 50,
          },
        },
      },
    ],
  },

  // ── Ads, Creatives & Audiences ────────────────────────────────────────
  {
    name: "list-ads",
    meta: {
      group: "Ads & Creatives",
      summary: "List ads in a Meta ad account.",
      description:
        "Returns ads with ID, name, ad set ID, campaign ID, creative reference, and delivery status.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ACCOUNT_PATH, query: LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{account_id}/ads" },
    pagination: GRAPH_PAGINATION,
    examples: [
      {
        input: {
          path: { account_id: "act_123456789" },
          query: {
            fields:
              "id,name,adset_id,status,effective_status,creative{id,title}",
            limit: 50,
          },
        },
      },
    ],
  },
  {
    name: "list-ad-creatives",
    meta: {
      group: "Ads & Creatives",
      summary: "List ad creatives in a Meta ad account.",
      description:
        "Returns creative IDs, titles, body copy, call-to-action types, and thumbnail URLs.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ACCOUNT_PATH, query: LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/{account_id}/adcreatives" },
    pagination: GRAPH_PAGINATION,
    examples: [
      {
        input: {
          path: { account_id: "act_123456789" },
          query: { fields: "id,name,title,body,thumbnail_url", limit: 25 },
        },
      },
    ],
  },
  {
    name: "list-custom-audiences",
    meta: {
      group: "Ads & Creatives",
      summary: "List custom and lookalike audiences in a Meta ad account.",
      description:
        "Returns audience IDs, names, subtypes, approximate counts, and delivery statuses.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["path"],
      properties: { path: ACCOUNT_PATH, query: LIST_QUERY },
      additionalProperties: false,
    },
    request: {
      method: "GET",
      path: "/{account_id}/customaudiences",
    },
    pagination: GRAPH_PAGINATION,
    examples: [
      {
        input: {
          path: { account_id: "act_123456789" },
          query: {
            fields: "id,name,subtype,approximate_count_lower_bound",
            limit: 25,
          },
        },
      },
    ],
  },
];

export const metaAds: ProviderDefinition = {
  name: "meta-ads",
  meta: {
    title: "Meta Ads",
    topics: ["ads"],
    kind: "app",
    logo,
    summary:
      "A team's Meta Ads: ad accounts, campaign insights, spend and ROAS reports, budget controls, creatives and custom audiences.",
    homepage: "https://adsmanager.facebook.com",
    documentation: "https://developers.facebook.com/docs/marketing-apis",
    ask: [
      {
        say: "Pull campaign spend, clicks, and CTR for the last 7 days on our Meta ad account.",
        operation: "get-insights",
      },
      {
        say: "List all active Meta campaigns and their daily budgets.",
        operation: "list-campaigns",
      },
      {
        say: "Pause underperforming Meta campaign 120210000000001.",
        operation: "update-object",
      },
    ],
    limits: [
      "Setting campaign, ad set, or ad `status` to `ACTIVE` or raising budgets spends the team's ad budget immediately.",
      "Budgets (`daily_budget`, `lifetime_budget`) are expressed in the ad account's minor currency unit (for example `5000` for `$50.00` USD).",
      "Billing/funding source edits, Business Manager user/token management, and permanent deletions are excluded.",
    ],
    keySource: {
      url: "https://developers.facebook.com/docs/marketing-api/system-users",
      steps: [
        "Open Meta Business Settings → Users → System Users and create or select a System User assigned to your ad accounts.",
        "Generate a System User access token scoped to `ads_read` (and `ads_management` if agents should pause/update campaigns).",
        "Save `accessToken` in your Duang team vault.",
      ],
    },
  },
  hosts: ["https://graph.facebook.com/v22.0"],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "accessToken",
        label: "System User access token",
        placeholder: "EAA...",
      },
    ],
    inject: [
      { in: "header", name: "Authorization", value: "Bearer {accessToken}" },
    ],
  },
  failure,
  operations,
};
