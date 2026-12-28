import {
  type Answered,
  at,
  type CostDefinition,
  type FailureKind,
  filled,
  items,
  type Json,
  type JsonSchema,
  type OperationDefinition,
  type ProviderDefinition,
  type ProviderResponse,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import { paged, serving } from "../serve";
import { COUNTRY_LOCATIONS } from "./countries";
import keywordIdeasFixture from "./fixtures/keyword-ideas.json" with {
  type: "json",
};
import searchVolumeFixture from "./fixtures/search-volume.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";
import { SERVES } from "./serves";

// DataForSEO sells SEO data by the request, in dollars. Every answer carries its price (`cost`, in
// US dollars, for the request and for each task), and that is what a call is metered at, in
// millionths of a dollar (see `USAGE`).
//
// Every endpoint takes a JSON array of tasks, and a `live` endpoint takes exactly one. The
// answer is an envelope, `{ status_code, tasks: [{ status_code, result }] }`, and what was found
// is `tasks[0].result`.
//
// The HTTP status is not the whole story: DataForSEO puts what happened to the task in
// `status_code`, at the top and in the task, and many failures arrive as HTTP 200 with the real
// code in `tasks[0].status_code` (see `statusOf`). 20000 is success; 40xxx is a request or an
// account that cannot be served; 50xxx is DataForSEO's or a third party's.
//
// Checked against real responses (fixtures/, recorded with record.ts): a login DataForSEO does not
// know is HTTP 401 with 40100; a location that does not exist is HTTP 200 with the task at 40501
// ("Invalid Field"), not charged; a keyword Google Ads has no data for comes back with every
// metric null, and is charged; seeds Labs has no ideas for come back as `items_count` 0 with
// `items` and `total_count` null, and are charged; and a page of ideas after the first is the
// `offset` asked for. An account that had not been verified by email and phone was seen to be
// refused with HTTP 403 and 40104 (not recorded), which the default reading takes as a refused
// credential. DataForSEO accepts a field it does not know and goes on, so a misspelled `limit`
// costs the default of 700 results: the operations refuse fields they do not name.
//
// Not seen: a task at 40102 ("no search results"), which is read as no result and assumed to be
// charged; every other code below, which is from the table in the documentation.
//
// The search volume and the keyword ideas of Google are written by hand above, with the
// capabilities they serve. Every other endpoint of the API is DataForSEO's own OpenAPI document
// (see generate.ts), read as a team's import of it is: each takes the body the document gives, a
// list of tasks, and is named for its path (`serp-google-organic-live-advanced`). They are
// listed by product and by the engine, the store or the data they are about: SERP (Google, Bing,
// YouTube, Yahoo, Baidu, Naver, Seznam), Keywords Data, Labs, Backlinks, On-Page, Domain
// Analytics, Content Analysis, AI Optimization, Merchant, App Data and Business Data. Those that
// end in `live` answer at once. The others post a task (`task-post`), which DataForSEO works on
// and charges for, and read it by its id (`task-get`, with `tasks-ready` to say which are done).
// What is not here is the account's own: its balance, its limits and the resending of a webhook.
// The same envelope and the same codes are around every answer, so `failure` reads them all, and
// none of the operations of the document was recorded: no answer of them was seen.

/** What DataForSEO says a call cost, in millionths of a dollar. */
const charged = ({ response }: Answered): number | null => {
  const dollars = at(response.body, "cost");
  return typeof dollars === "number" ? Math.round(dollars * 1_000_000) : null;
};

/** Where DataForSEO says what a call cost the account it was made with. */
const COST: CostDefinition = {
  amount: ({ response }) => {
    const dollars = at(response.body, "cost");
    return typeof dollars === "number" ? dollars : null;
  },
  unit: "usd",
  // The cost of the whole request, and the cost of each of its tasks.
  fields: ["cost", "tasks[].cost"],
};

/**
 * What is held for a task: $0.50. The recordings show a task at a cent or less (a live page of
 * Google results $0.002, a task $0.0006, the labs, the backlinks and the technologies $0.011 to
 * $0.024), and the most a request of 1,000 results comes to is about $0.11, so this is more than a
 * task of any of these can take. A request is a list of tasks, and holds that for each.
 */
const TASK_HOLD = 500_000;

const USAGE: UsageDefinition = {
  meters: {
    micro_usd: {
      estimate: (input) =>
        TASK_HOLD *
        Math.max(1, Array.isArray(input.body) ? input.body.length : 1),
      count: charged,
    },
  },
};

/**
 * A task that is read by its id says again what it cost to post, which was charged then (the
 * recordings: $0.0006 when posted and $0.0006 when read), so reading is not charged again.
 */
const READS = /-task-get(-\w+)?$/;

/**
 * Not metered: the crawl of a site (`on-page-task-post`) costs by the pages it is told to crawl, up
 * to a million, and it is stopped by `on-page-force-stop`; neither is a read of data.
 */
const NOT_METERED = new Set(["on-page-task-post", "on-page-force-stop"]);

/** The schema of an object without the `cost` member. */
const withoutMember = <T extends object>(schema: T): T => {
  const shape = schema as {
    readonly properties?: Readonly<Record<string, unknown>>;
    readonly required?: readonly string[];
  };
  if (shape.properties === undefined) return schema;
  const { cost: _cost, ...properties } = shape.properties;
  return {
    ...schema,
    properties,
    ...(shape.required === undefined
      ? {}
      : { required: shape.required.filter((name) => name !== "cost") }),
  };
};

/**
 * The schema of an answer without its `cost`, and without the `cost` of each of its `tasks`, which
 * are taken out of what the caller gets.
 */
type Output = NonNullable<OperationDefinition["output"]>;
const withoutCost = (output: Output): Output => {
  const outer = withoutMember(output) as {
    readonly properties?: Readonly<Record<string, unknown>>;
  };
  const tasks = outer.properties?.tasks as
    | { readonly items?: object }
    | undefined;
  if (tasks?.items === undefined || typeof tasks.items !== "object")
    return outer as Output;
  return {
    ...outer,
    properties: {
      ...outer.properties,
      tasks: { ...tasks, items: withoutMember(tasks.items) },
    },
  } as Output;
};

const metered = (operation: OperationDefinition): OperationDefinition => {
  if (NOT_METERED.has(operation.name)) return operation;
  const { output, ...rest } = operation;
  const usage: UsageDefinition = READS.test(operation.name)
    ? { meters: {} }
    : USAGE;
  return {
    ...rest,
    ...(output === undefined ? {} : { output: withoutCost(output) }),
    usage,
    cost: COST,
  };
};

/** What DataForSEO says happened to the request: the task's code, else the whole request's. */
function statusOf({ response }: Answered): number | undefined {
  const code = at(response.body, "tasks", 0, "status_code");
  if (typeof code === "number") return code;
  const whole = at(response.body, "status_code");
  return typeof whole === "number" ? whole : undefined;
}

// What a code means for the caller, from the table of codes in DataForSEO's documentation. A code
// that is not here is read by its range.
const CODES: Readonly<Record<number, FailureKind | "ok">> = {
  20000: "ok",
  20100: "ok",
  // A notice with recommendations, and a task that completed with some pages missing and was not
  // charged for them: neither is a failure.
  40007: "ok",
  40106: "ok",
  // No results is the answer to a request that found nothing: `noResult` reads it.
  40102: "ok",
  40100: "credential_refused",
  40104: "credential_refused",
  40201: "credential_refused",
  40207: "credential_refused",
  // The account cannot pay, or may not spend more: there is no kind for that, so it is a rejection
  // and the answer's own words say why.
  40200: "provider_rejected",
  40203: "provider_rejected",
  40210: "provider_rejected",
  40202: "rate_limited",
  40209: "rate_limited",
  // The task did not run, and can be asked again.
  40101: "provider_unavailable",
  40103: "provider_unavailable",
  40601: "provider_unavailable",
  40602: "provider_unavailable",
};

const failure = (answered: Answered): FailureKind | undefined => {
  const code = statusOf(answered);
  if (code === undefined) return undefined;
  const known = CODES[code];
  if (known === "ok") return undefined;
  if (known !== undefined) return known;
  if (code >= 50000) return "provider_unavailable";
  return code >= 40000 ? "provider_rejected" : undefined;
};

/** What was found: the `result` of the task. */
const resultOf = ({
  response,
}: {
  readonly response: ProviderResponse;
}): Json | undefined => at(response.body, "tasks", 0, "result");

/** Whether the task succeeded, which is the code the answer says and not the HTTP status. */
const succeeded = (answered: Answered): boolean => statusOf(answered) === 20000;

/** Search volumes: no keyword has a volume. Google Ads answers every keyword, with nulls. */
const noVolume = (answered: Answered): boolean =>
  statusOf(answered) === 40102 ||
  (succeeded(answered) &&
    !items(resultOf(answered)).some(
      (one) => typeof at(one, "search_volume") === "number",
    ));

/** Keyword ideas: no idea. Labs answers with `items_count` 0 and `items` null. */
const noIdeas = (answered: Answered): boolean =>
  statusOf(answered) === 40102 ||
  (succeeded(answered) && !filled(at(resultOf(answered), 0, "items")));

/** The answer's envelope, around a `result` that differs from one endpoint to the next. */
const answerOf = (result: Json): Exclude<JsonSchema, boolean> =>
  ({
    type: "object",
    properties: {
      cost: { type: "number" },
      tasks: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          properties: {
            status_code: { type: "integer" },
            cost: { type: "number" },
            result,
          },
          required: ["status_code"],
        },
      },
    },
    required: ["tasks"],
  }) as Exclude<JsonSchema, boolean>;

const LANGUAGE_CODE = { type: "string", minLength: 2, maxLength: 10 } as const;
const LOCATION_CODE = { type: "integer", minimum: 1 } as const;
const LOCATION_NAME = { type: "string", minLength: 1 } as const;
const LANGUAGE_NAME = { type: "string", minLength: 1 } as const;
const DATE = {
  type: "string",
  pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
} as const;

const searchVolume: OperationDefinition = {
  name: "search-volume",
  meta: {
    summary: "Keyword search volume on Google, per month, from Google Ads.",
    description:
      "Asks Google Ads for the monthly search volume of up to 1000 keywords at once, with the competition, the cost per click and the bids for the top of the page. `location_code` or `location_name` and `language_code` choose where; without a location the volume is worldwide. The answer is DataForSEO's: the keywords are in `tasks[0].result`, each with `keyword` and `search_volume`.",
    group: "Keywords Data Google Ads",
    notes: [
      "The body is a list of one task. `location_name` is a name such as `United States`; `date_from` and `date_to` (`yyyy-mm-dd`) bound the months, and `search_partners` adds Google's partner sites.",
      "DataForSEO charges the team's own account for a request, at a price that does not depend on how many keywords it holds, up to 1000. The price is in the answer, in dollars, as `cost`.",
      "An account can send at most 12 requests a minute to Google Ads endpoints, and one that has not been verified by email and phone is refused.",
      "A keyword Google Ads has no data for comes back with every metric null. When no keyword has a volume the call ends with no result, and the request is still charged.",
      "Close variants of a keyword share one combined volume. Keywords are made lower case, are at most 80 characters and 10 words, and cannot hold characters such as emoji.",
    ],
  },
  examples: [
    {
      input: {
        body: [
          {
            keywords: ["coffee maker", "espresso machine"],
            location_code: 2840,
            language_code: "en",
          },
        ],
      },
    },
    {
      input: {
        body: [
          {
            keywords: ["kaffeemaschine"],
            location_name: "Germany",
            language_code: "de",
            date_from: "2026-01-01",
          },
        ],
      },
    },
  ],
  capability: {
    name: "google.keywords.volume",
    input: (asked) => ({
      body: [
        {
          keywords: asked.keywords,
          // A country the table does not have becomes 0, which the operation does not take, so the
          // provider is passed over instead of being asked for the volume of the whole world.
          location_code: COUNTRY_LOCATIONS[String(asked.country)] ?? 0,
          language_code: asked.language,
        },
      ],
    }),
    output: (answered) => ({
      keywords: items(resultOf(answered)).map((one) => ({
        keyword: at(one, "keyword"),
        search_volume: at(one, "search_volume") ?? undefined,
      })),
    }),
  },
  // A POST that only reads.
  effect: "read",
  input: parameters({
    body: {
      type: "array",
      minItems: 1,
      maxItems: 1,
      items: {
        type: "object",
        properties: {
          keywords: {
            type: "array",
            items: { type: "string", minLength: 1, maxLength: 80 },
            minItems: 1,
            maxItems: 1000,
          },
          location_code: LOCATION_CODE,
          location_name: LOCATION_NAME,
          location_coordinate: {
            type: "string",
            pattern: "^-?[0-9.]+,-?[0-9.]+$",
          },
          language_code: LANGUAGE_CODE,
          language_name: LANGUAGE_NAME,
          search_partners: { type: "boolean" },
          date_from: DATE,
          date_to: DATE,
          sort_by: {
            enum: [
              "relevance",
              "search_volume",
              "competition_index",
              "low_top_of_page_bid",
              "high_top_of_page_bid",
            ],
          },
        },
        required: ["keywords"],
      },
    },
  }),
  noResult: { when: noVolume, billed: true },
  output: answerOf({
    type: "array",
    items: {
      type: "object",
      properties: {
        keyword: { type: "string" },
        search_volume: { type: ["integer", "null"] },
      },
      required: ["keyword"],
    },
  }),
  request: {
    method: "POST",
    path: "/v3/keywords_data/google_ads/search_volume/live",
  },
};

/** Where DataForSEO stops advising `offset` and offers `offset_token` instead. */
const OFFSET_LIMIT = 10_000;

/**
 * The next page of a list that DataForSEO pages with `offset`: it starts after the items this one
 * gave, until there are no more (`total_count` has been reached, or a page is empty) or `offset` has
 * reached where DataForSEO advises another way of paging.
 */
const byOffset: NonNullable<OperationDefinition["pagination"]>["next"] = (
  answered,
) => {
  const result = at(resultOf(answered), 0);
  const counted = at(result, "items_count");
  // `items_count` is how many items the page holds; the app stores leave it out.
  const length =
    typeof counted === "number" ? counted : items(at(result, "items")).length;
  if (length === 0) return null;
  const total = at(result, "total_count");
  const [task] = items(answered.input.body);
  const asked = at(task, "offset");
  // The offset the answer says it is at, which is the one asked for.
  const current = at(result, "offset") ?? asked;
  const next = (typeof current === "number" ? current : 0) + length;
  if (next >= OFFSET_LIMIT) return null;
  if (typeof total === "number" && next >= total) return null;
  return {
    body: [{ ...(task as Readonly<Record<string, Json>>), offset: next }],
  };
};

const keywordIdeas: OperationDefinition = {
  name: "keyword-ideas",
  meta: {
    summary:
      "Keywords related to some seed keywords, with their search volume, from DataForSEO Labs.",
    description:
      'Gives keyword ideas, for the task that is the one item of the body, for up to 200 seed keywords from DataForSEO\'s own keyword database, most relevant first, each with its Google Ads search volume, cost per click and competition. `location_code` or `location_name` (such as `United States`) is required; `language_code` is optional and, left out, is the language with most keywords in the location. `limit` (up to 1000, 700 when left out) is how many ideas to return, and `offset` where they start. `closely_variants` asks for phrase match instead of broad match, and `ignore_synonyms` leaves out near duplicates. `filters` and `order_by` are DataForSEO\'s own, such as `["keyword_info.search_volume", ">", 100]` and `["keyword_info.search_volume,desc"]`. The answer is DataForSEO\'s: the ideas are in `tasks[0].result[0].items`, each with `keyword` and `keyword_info`.',
    group: "Labs Google",
    notes: [
      "DataForSEO charges the team's own account for a request, a base price and a little for each idea returned. The price is in the answer, in dollars, as `cost`.",
      "Without `limit` the answer holds 700 ideas, each with twelve months of volumes, and can be large.",
      "An account that has not been verified by email and phone is refused.",
    ],
  },
  examples: [
    {
      input: {
        body: [
          {
            keywords: ["coffee maker"],
            location_code: 2840,
            language_code: "en",
            limit: 10,
          },
        ],
      },
    },
    {
      input: {
        body: [
          {
            keywords: ["coffee maker", "espresso machine"],
            location_name: "United Kingdom",
            limit: 20,
            filters: ["keyword_info.search_volume", ">", 100],
            order_by: ["keyword_info.search_volume,desc"],
          },
        ],
      },
    },
  ],
  capability: {
    name: "google.keywords.ideas",
    input: (asked) => ({
      body: [
        {
          keywords: asked.keywords,
          // The operation takes nothing without a location, so a country the table does not have
          // passes the provider over.
          location_code: COUNTRY_LOCATIONS[String(asked.country)],
          language_code: asked.language,
          limit: asked.limit ?? 100,
        },
      ],
    }),
    output: (answered) => ({
      keywords: items(at(resultOf(answered), 0, "items")).map((one) => ({
        keyword: at(one, "keyword"),
        search_volume: at(one, "keyword_info", "search_volume") ?? undefined,
      })),
    }),
  },
  // A POST that only reads.
  effect: "read",
  input: parameters({
    body: {
      type: "array",
      minItems: 1,
      maxItems: 1,
      items: {
        type: "object",
        properties: {
          keywords: {
            type: "array",
            items: { type: "string", minLength: 1 },
            minItems: 1,
            maxItems: 200,
          },
          location_code: LOCATION_CODE,
          location_name: LOCATION_NAME,
          language_code: LANGUAGE_CODE,
          language_name: LANGUAGE_NAME,
          closely_variants: { type: "boolean" },
          ignore_synonyms: { type: "boolean" },
          limit: { type: "integer", minimum: 1, maximum: 1000 },
          offset: { type: "integer", minimum: 0 },
          filters: { type: "array", minItems: 1 },
          order_by: { type: "array", items: { type: "string" }, maxItems: 3 },
        },
        required: ["keywords"],
        anyOf: [
          { required: ["location_code"] },
          { required: ["location_name"] },
        ],
      },
    },
  }),
  noResult: { when: noIdeas, billed: true },
  pagination: { next: byOffset },
  output: answerOf({
    type: "array",
    minItems: 1,
    items: {
      type: "object",
      properties: {
        total_count: { type: "integer" },
        items_count: { type: "integer" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              keyword: { type: "string" },
              keyword_info: {
                type: "object",
                properties: { search_volume: { type: ["integer", "null"] } },
              },
            },
            required: ["keyword"],
          },
        },
      },
      required: ["items"],
    },
  }),
  request: {
    method: "POST",
    path: "/v3/dataforseo_labs/google/keyword_ideas/live",
  },
};

/**
 * The generated operations that page with `offset`, by name. A second page was asked of DataForSEO
 * and gave other items for all of them but the two app stores, which DataForSEO documents the same
 * way (`offset`, `limit` and the `total_count` of the answer) and which cost far more to ask.
 */
const PAGING = Object.fromEntries(
  [
    "backlinks-backlinks-live",
    "backlinks-anchors-live",
    "backlinks-referring-domains-live",
    "dataforseo-labs-amazon-related-keywords-live",
    "dataforseo-labs-amazon-ranked-keywords-live",
    "dataforseo-labs-amazon-product-competitors-live",
    "dataforseo-labs-google-ranked-keywords-live",
    "dataforseo-labs-google-competitors-domain-live",
    "app-data-apple-app-listings-search-live",
    "app-data-google-app-listings-search-live",
  ].map((name) => [name, { next: byOffset }]),
);

export const dataforseo: ProviderDefinition = {
  name: "dataforseo",
  meta: {
    title: "DataForSEO",
    topics: ["seo", "ecommerce"],
    kind: "data",
    logo,
    summary:
      "SEO data: search results, keyword volumes, backlinks, on-page audits, domain data, AI search, shops and app stores.",
    homepage: "https://dataforseo.com",
    ask: [
      {
        say: "How many times are “coffee maker” and “espresso machine” searched on Google each month in the US?",
        operation: "search-volume",
        sample: sampleOf(searchVolumeFixture),
        reply:
          "## Google search volume in the US\n\n| Keyword | Searches per month | Competition | Average cost per click |\n|---|---|---|---|\n| **espresso machine** | 368,000 | High | $1.15 |\n| **coffee maker** | 201,000 | High | $0.83 |\n\n“espresso machine” is searched almost twice as often as “coffee maker”, and costs more per click. Top-of-page ads run $0.44 to $1.79 for the first and $0.29 to $2.04 for the second. Both are highly competitive for advertisers.\n\nWant ideas for related keywords?",
      },
      {
        say: "Suggest keywords related to “coffee maker”, with how often each is searched.",
        operation: "keyword-ideas",
        sample: sampleOf(keywordIdeasFixture),
        reply:
          "## Keyword ideas for “coffee maker”\n\nDataForSEO has about **1.17 million** related keywords. The first two, by volume:\n\n| Keyword | Searches per month | Competition | Cost per click |\n|---|---|---|---|\n| **coffee shops** | 2,740,000 | Low | $0.48 |\n| **7 brew coffee** | 2,240,000 | Low | $1.38 |\n\nBoth are about drinking coffee out, not about buying a machine, so they may not suit a coffee maker site.\n\nWant me to narrow the ideas to ones with buying intent?",
      },
    ],
    documentation: "https://docs.dataforseo.com/v3/",
    keySource: {
      url: "https://app.dataforseo.com/api-access",
      steps: [
        "Sign in to DataForSEO and verify your email and phone number: an account that is not verified is refused.",
        "Open the API Access page.",
        "Copy your login and your API password. The API password is the one made for the API on that page, not the one you sign in with.",
      ],
    },
  },
  hosts: ["https://api.dataforseo.com"],
  headers: { Accept: "application/json" },
  auth: {
    fields: ["login", "password"],
    inject: [{ in: "basic", username: "{login}", password: "{password}" }],
  },
  failure,
  operations: [
    searchVolume,
    keywordIdeas,
    ...serving(operationsOf(generated), SERVES).map(paged(PAGING)),
  ].map(metered),
};
