import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { logo } from "./logo";

// TikTok Marketing API v1.3 (`business-api.tiktok.com/open_api/v1.3`): a team's TikTok Ads
// accounts connected via a TikTok For Business Advertiser `Access-Token`. Covers advertiser
// profiles, Business Centers, synchronous integrated performance reports, campaigns, ad groups,
// ads (with status/budget controls), custom audiences, and creative assets. Excludes Business
// Center user/billing administration and permanent asset deletion.

const HOST = "https://business-api.tiktok.com/open_api/v1.3";

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status === 401) return "credential_refused";
  if (response.status === 429) return "rate_limited";
  const code = at(response.body, "code");
  if (typeof code === "number" && code !== 0) {
    if (code === 40105 || code === 40104) return "credential_refused";
    if (code === 40100) return "rate_limited";
    if (code >= 50000 && code < 60000) return "provider_unavailable";
    return "provider_rejected";
  }
  if (response.status === 403) return "provider_rejected";
  return undefined;
};

const PAGE_PAGINATION: NonNullable<OperationDefinition["pagination"]> = {
  next: ({ input, response }) => {
    const page = at(response.body, "data", "page_info", "page");
    const totalPage = at(response.body, "data", "page_info", "total_page");
    if (
      typeof page !== "number" ||
      typeof totalPage !== "number" ||
      page >= totalPage
    ) {
      return null;
    }
    return { query: { ...input.query, page: page + 1 } };
  },
};

const ADVERTISER_LIST_QUERY = {
  type: "object",
  required: ["advertiser_id"],
  properties: {
    advertiser_id: { type: "string", minLength: 1 },
    filtering: { type: "string" },
    fields: { type: "string" },
    page: { type: "integer", minimum: 1 },
    page_size: { type: "integer", minimum: 1, maximum: 1000 },
  },
} as const;

const operations: readonly OperationDefinition[] = [
  // ── Accounts ──────────────────────────────────────────────────────────
  {
    name: "get-advertiser-info",
    meta: {
      group: "Accounts",
      summary:
        "Retrieve metadata, currency, timezone, and status for TikTok ad accounts.",
      description:
        'Returns account details for one or more `advertiser_ids` (JSON-encoded array string, e.g. `["7123456789012345678"]`), including name, currency, timezone, balance, and status.',
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["advertiser_ids"],
          properties: {
            advertiser_ids: { type: "string", minLength: 2 },
            fields: { type: "string" },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/advertiser/info/" },
    examples: [
      {
        input: {
          query: { advertiser_ids: '["7123456789012345678"]' },
        },
      },
    ],
  },
  {
    name: "list-business-centers",
    meta: {
      group: "Accounts",
      summary:
        "List TikTok Business Centers accessible to the connected token.",
      description:
        "Returns Business Center IDs, names, roles, and currencies visible to the connected TikTok For Business token.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            bc_id: { type: "string" },
            page: { type: "integer", minimum: 1 },
            page_size: { type: "integer", minimum: 1, maximum: 50 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/bc/get/" },
    pagination: PAGE_PAGINATION,
    examples: [{ input: { query: { page: 1, page_size: 20 } } }],
  },

  // ── Reporting ─────────────────────────────────────────────────────────
  {
    name: "get-integrated-report",
    meta: {
      group: "Reporting",
      summary:
        "Pull synchronous TikTok Ads performance metrics by campaign, ad group, or ad.",
      description:
        "Queries spend, impressions, clicks, CTR, CPC, CPM, conversions, and ROAS across `data_level` (`AUCTION_ADVERTISER`, `AUCTION_CAMPAIGN`, `AUCTION_ADGROUP`, `AUCTION_AD`). Pass `dimensions` and `metrics` as JSON-encoded string arrays.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: [
            "advertiser_id",
            "report_type",
            "data_level",
            "dimensions",
            "metrics",
          ],
          properties: {
            advertiser_id: { type: "string", minLength: 1 },
            service_type: { type: "string", enum: ["AUCTION", "RESERVATION"] },
            report_type: {
              type: "string",
              enum: ["BASIC", "AUDIENCE", "PLAYABLE_MATERIAL", "CATALOG"],
            },
            data_level: {
              type: "string",
              enum: [
                "AUCTION_ADVERTISER",
                "AUCTION_CAMPAIGN",
                "AUCTION_ADGROUP",
                "AUCTION_AD",
              ],
            },
            dimensions: { type: "string", minLength: 2 },
            metrics: { type: "string", minLength: 2 },
            start_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            end_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            lifetime: { type: "boolean" },
            filtering: { type: "string" },
            order_field: { type: "string" },
            order_type: { type: "string", enum: ["ASC", "DESC"] },
            page: { type: "integer", minimum: 1 },
            page_size: { type: "integer", minimum: 1, maximum: 1000 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/report/integrated/get/" },
    pagination: PAGE_PAGINATION,
    examples: [
      {
        input: {
          query: {
            advertiser_id: "7123456789012345678",
            report_type: "BASIC",
            data_level: "AUCTION_CAMPAIGN",
            dimensions: '["campaign_id","stat_time_day"]',
            metrics:
              '["spend","impressions","clicks","cpc","ctr","conversion"]',
            start_date: "2026-03-01",
            end_date: "2026-03-07",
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
      summary: "List campaigns in a TikTok ad account.",
      description:
        "Returns campaign IDs, names, objectives, budgets, budget modes, and delivery statuses for `advertiser_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: { query: ADVERTISER_LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/campaign/get/" },
    pagination: PAGE_PAGINATION,
    examples: [
      {
        input: {
          query: {
            advertiser_id: "7123456789012345678",
            page: 1,
            page_size: 25,
          },
        },
      },
    ],
  },
  {
    name: "create-campaign",
    meta: {
      group: "Campaigns",
      summary: "Create a new TikTok ad campaign.",
      description:
        "Creates a campaign with `objective_type` (e.g. `TRAFFIC`, `WEB_CONVERSIONS`, `LEAD_GENERATION`, `REACH`), `budget_mode`, and optional `budget`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["advertiser_id", "campaign_name", "objective_type"],
          properties: {
            advertiser_id: { type: "string", minLength: 1 },
            campaign_name: { type: "string", minLength: 1 },
            objective_type: { type: "string", minLength: 1 },
            budget_mode: {
              type: "string",
              enum: [
                "BUDGET_MODE_INFINITE",
                "BUDGET_MODE_DAY",
                "BUDGET_MODE_TOTAL",
              ],
            },
            budget: { type: "number", minimum: 0 },
            operation_status: { type: "string", enum: ["ENABLE", "DISABLE"] },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/campaign/create/" },
    examples: [
      {
        input: {
          body: {
            advertiser_id: "7123456789012345678",
            campaign_name: "Spring Launch Traffic",
            objective_type: "TRAFFIC",
            budget_mode: "BUDGET_MODE_DAY",
            budget: 100,
            operation_status: "DISABLE",
          },
        },
      },
    ],
  },
  {
    name: "update-campaign",
    meta: {
      group: "Campaigns",
      summary: "Update a TikTok campaign's name or budget.",
      description:
        "Modifies `campaign_name` or `budget` on an existing TikTok campaign.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["advertiser_id", "campaign_id"],
          properties: {
            advertiser_id: { type: "string", minLength: 1 },
            campaign_id: { type: "string", minLength: 1 },
            campaign_name: { type: "string" },
            budget: { type: "number", minimum: 0 },
          },
          additionalProperties: true,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/campaign/update/" },
    examples: [
      {
        input: {
          body: {
            advertiser_id: "7123456789012345678",
            campaign_id: "1789012345678901",
            budget: 150,
          },
        },
      },
    ],
  },
  {
    name: "update-campaign-status",
    meta: {
      group: "Campaigns",
      summary: "Enable or pause one or more TikTok ad campaigns.",
      description:
        "Sets `operation_status` (`ENABLE` or `DISABLE`) for one or more `campaign_ids`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["advertiser_id", "campaign_ids", "operation_status"],
          properties: {
            advertiser_id: { type: "string", minLength: 1 },
            campaign_ids: {
              type: "array",
              minItems: 1,
              maxItems: 20,
              items: { type: "string", minLength: 1 },
            },
            operation_status: { type: "string", enum: ["ENABLE", "DISABLE"] },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/campaign/status/update/" },
    examples: [
      {
        input: {
          body: {
            advertiser_id: "7123456789012345678",
            campaign_ids: ["1789012345678901"],
            operation_status: "DISABLE",
          },
        },
      },
    ],
  },

  // ── Ad Groups & Ads ───────────────────────────────────────────────────
  {
    name: "list-adgroups",
    meta: {
      group: "Ad Groups & Ads",
      summary: "List ad groups in a TikTok ad account.",
      description:
        "Returns ad group IDs, targeting, budgets, bid strategy, schedule, and delivery status for `advertiser_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: { query: ADVERTISER_LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/adgroup/get/" },
    pagination: PAGE_PAGINATION,
    examples: [
      {
        input: {
          query: {
            advertiser_id: "7123456789012345678",
            page: 1,
            page_size: 25,
          },
        },
      },
    ],
  },
  {
    name: "update-adgroup-status",
    meta: {
      group: "Ad Groups & Ads",
      summary: "Enable or pause one or more TikTok ad groups.",
      description:
        "Sets `operation_status` (`ENABLE` or `DISABLE`) for one or more `adgroup_ids`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["advertiser_id", "adgroup_ids", "operation_status"],
          properties: {
            advertiser_id: { type: "string", minLength: 1 },
            adgroup_ids: {
              type: "array",
              minItems: 1,
              maxItems: 20,
              items: { type: "string", minLength: 1 },
            },
            operation_status: { type: "string", enum: ["ENABLE", "DISABLE"] },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/adgroup/status/update/" },
    examples: [
      {
        input: {
          body: {
            advertiser_id: "7123456789012345678",
            adgroup_ids: ["1789012345678902"],
            operation_status: "DISABLE",
          },
        },
      },
    ],
  },
  {
    name: "list-ads",
    meta: {
      group: "Ad Groups & Ads",
      summary: "List ads and creative bindings in a TikTok ad account.",
      description:
        "Returns ad IDs, ad text, landing page URLs, call-to-action labels, creative IDs, and review/delivery status for `advertiser_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: { query: ADVERTISER_LIST_QUERY },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/ad/get/" },
    pagination: PAGE_PAGINATION,
    examples: [
      {
        input: {
          query: {
            advertiser_id: "7123456789012345678",
            page: 1,
            page_size: 25,
          },
        },
      },
    ],
  },
  {
    name: "update-ad-status",
    meta: {
      group: "Ad Groups & Ads",
      summary: "Enable or pause one or more TikTok ads.",
      description:
        "Sets `operation_status` (`ENABLE` or `DISABLE`) for one or more `ad_ids`.",
    },
    effect: "write",
    input: {
      type: "object",
      required: ["body"],
      properties: {
        body: {
          type: "object",
          required: ["advertiser_id", "ad_ids", "operation_status"],
          properties: {
            advertiser_id: { type: "string", minLength: 1 },
            ad_ids: {
              type: "array",
              minItems: 1,
              maxItems: 20,
              items: { type: "string", minLength: 1 },
            },
            operation_status: { type: "string", enum: ["ENABLE", "DISABLE"] },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    request: { method: "POST", path: "/ad/status/update/" },
    examples: [
      {
        input: {
          body: {
            advertiser_id: "7123456789012345678",
            ad_ids: ["1789012345678903"],
            operation_status: "DISABLE",
          },
        },
      },
    ],
  },

  // ── Audiences & Assets ────────────────────────────────────────────────
  {
    name: "list-custom-audiences",
    meta: {
      group: "Audiences & Assets",
      summary: "List custom and lookalike audiences in a TikTok ad account.",
      description:
        "Returns audience IDs, names, audience types, cover counts, and availability statuses for `advertiser_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["advertiser_id"],
          properties: {
            advertiser_id: { type: "string", minLength: 1 },
            custom_audience_ids: { type: "string" },
            page: { type: "integer", minimum: 1 },
            page_size: { type: "integer", minimum: 1, maximum: 100 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/dmp/custom_audience/list/" },
    pagination: PAGE_PAGINATION,
    examples: [
      {
        input: {
          query: {
            advertiser_id: "7123456789012345678",
            page: 1,
            page_size: 20,
          },
        },
      },
    ],
  },
  {
    name: "list-videos",
    meta: {
      group: "Audiences & Assets",
      summary: "List uploaded video assets in a TikTok ad account.",
      description:
        "Returns video IDs, file names, durations, resolutions, and preview URLs available for ads in `advertiser_id`.",
    },
    effect: "read",
    input: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "object",
          required: ["advertiser_id"],
          properties: {
            advertiser_id: { type: "string", minLength: 1 },
            filtering: { type: "string" },
            page: { type: "integer", minimum: 1 },
            page_size: { type: "integer", minimum: 1, maximum: 100 },
          },
        },
      },
      additionalProperties: false,
    },
    request: { method: "GET", path: "/file/video/ad/search/" },
    pagination: PAGE_PAGINATION,
    examples: [
      {
        input: {
          query: {
            advertiser_id: "7123456789012345678",
            page: 1,
            page_size: 20,
          },
        },
      },
    ],
  },
];

export const tiktokAds: ProviderDefinition = {
  name: "tiktok-ads",
  meta: {
    title: "TikTok Ads",
    topics: ["ads"],
    kind: "app",
    logo,
    summary:
      "A team's TikTok Ads accounts: spend & conversion reports, campaigns, ad groups, ads, budget/status controls, audiences and creative assets.",
    homepage: "https://ads.tiktok.com",
    documentation: "https://business-api.tiktok.com/portal/docs",
    ask: [
      {
        say: "Pull last 7 days of spend, clicks, and conversions by campaign from TikTok Ads.",
        operation: "get-integrated-report",
      },
      {
        say: "List all campaigns in our TikTok ad account and check their budgets.",
        operation: "list-campaigns",
      },
      {
        say: "Pause underperforming TikTok campaign 1789012345678901.",
        operation: "update-campaign-status",
      },
    ],
    limits: [
      "Enabling campaigns, ad groups, or ads (`ENABLE`) or increasing budgets spends the team's TikTok ad budget immediately.",
      "Permanent deletion of campaigns, ad groups, ads, and Business Center billing/admin endpoints are excluded.",
    ],
    keySource: {
      url: "https://business-api.tiktok.com/portal/apps",
      steps: [
        "Open TikTok for Business Marketing API Portal and select your approved app (or create one for your Business Center).",
        "Authorize your advertiser account(s) via the app's Advertiser Authorization URL to obtain a long-lived `Access-Token`.",
        "Save `Access-Token` in your Duang team vault.",
      ],
    },
  },
  hosts: [HOST],
  headers: { Accept: "application/json" },
  auth: {
    fields: [
      {
        name: "accessToken",
        label: "Marketing API Access Token",
      },
    ],
    inject: [{ in: "header", name: "Access-Token", value: "{accessToken}" }],
  },
  failure,
  operations,
};
