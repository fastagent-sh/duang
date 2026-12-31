import {
  type Answered,
  at,
  Declined,
  decline,
  filled,
  type Input,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf, parameters } from "../input";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import { entries, num, textOf, wholeOf } from "../serve";
import listScrapersFixture from "./fixtures/list-scrapers.json" with {
  type: "json",
};
import scrapeFixture from "./fixtures/scrape.json" with { type: "json" };
import { generated } from "./generated";
import { scrapers } from "./generated/scrapers";
import { logo } from "./logo";
import { scraperOperation } from "./scraper";

// Bright Data is a web data platform: pre-built scrapers that turn a site's pages into structured
// JSON (LinkedIn, Instagram, TikTok, Amazon, X, Facebook, YouTube, Reddit, Google Maps and over a
// thousand more), and an API that fetches any page past the blocks that sites put up. It is served
// with a team's own key, and what runs is charged to its Bright Data account.
//
// `scrape` runs a scraper and answers with the records, for a run of less than a minute (a longer
// one answers 202 with a `snapshot_id`, which `scrape-progress` and `download-scrape-snapshot`
// follow). `trigger-collection` starts one that takes long and answers with the `snapshot_id` alone:
// the caller asks `scrape-progress` until its status is `ready` and downloads the records with
// `download-scrape-snapshot`. Which scraper is the `dataset_id`, and `list-scrapers`
// with a `domain` says which and what each takes as input. `unlock-url` fetches one page, or a
// search page of a search engine (with a SERP zone), through a zone of the team's own. The
// operations that manage a collection are Bright Data's documentation's endpoints (see
// generate.ts), read as a team's import of it is.
//
// Recorded (fixtures/, with record.ts): a key Bright Data does not know (`scrape-progress-invalid-key`),
// the lists of scrapers and of datasets, a snapshot that does not exist, and a run of the scraper of
// Instagram profiles on one profile: the 202 with its snapshot, the snapshot read until it is ready
// (`records` says how many it collected) and its records downloaded.
//
// Not here: the management of the account (zones, passwords,
// allowlists, balance), the proxy manager, the browser sessions and the delivery of a snapshot to
// storage or to a webhook.
//
// Beside the three above, the operations are of four kinds, all written from the pages of Bright
// Data's documentation (see generate.ts). The management of a collection and of the Dataset
// Marketplace (data that Bright Data has already collected, which is filtered and downloaded as a
// snapshot), business search, the web archive, Scraper Studio (the scrapers that a team built:
// run, read and control their jobs) and the results of an asynchronous Web Unlocker or SERP
// request are read as a team's import of an OpenAPI document is. And each pre-built scraper that
// the documentation names (Instagram, LinkedIn, TikTok, Facebook, X, Reddit, YouTube, Amazon,
// Google Maps, ChatGPT and more) is an operation of its own that runs `scrape` for its
// `dataset_id`, with what an item of its input has; it is told from `scrape` by the `dataset_id`
// in its request. A scraper that the documentation does not name, such as Walmart's or Target's, is
// run with `scrape`, and `list-scrapers` with a `domain` gives its `dataset_id`.

const DATASET_ID = {
  type: "string",
  minLength: 1,
  description:
    "The scraper to run, as `gd_...`; `list-scrapers` with a `domain` gives it.",
} as const;

const SCRAPER_INPUT = {
  input: {
    type: "array",
    minItems: 1,
    items: {
      type: "object",
      // Name the documented selectors for paid runs; arbitrary scraper-specific
      // settings are only safe to forward on the caller's own account.
      properties: { url: { type: "string" }, keyword: { type: "string" } },
      additionalProperties: true,
    },
    description:
      'What the scraper takes, one object for each thing to collect: `{ "url": "..." }` for a scraper that collects by URL, or the fields that discovery needs (such as `{ "keyword": "..." }`). Its input schema is in `list-scrapers`.',
  },
  type: {
    enum: ["discover_new"],
    description: "`discover_new` for a scraper that discovers what to collect.",
  },
  discover_by: {
    type: "string",
    minLength: 1,
    description:
      "How discovery looks (`keyword`, `url`, `user_name`, ...), when `type` is `discover_new`.",
  },
  limit_per_input: {
    type: "integer",
    minimum: 1,
    description:
      "The most records for each input, for a discovery that is open-ended.",
  },
  custom_output_fields: {
    type: "string",
    minLength: 1,
    description:
      "The fields of a record to keep, separated by `|`, such as `url|title`.",
  },
  include_errors: {
    type: "boolean",
    description: "Include in the records what could not be collected.",
  },
} as const;

/** A scraper's run: its list and its limits are the body, the rest is the query. */
const scraperInput = parameters({
  query: {
    dataset_id: DATASET_ID,
    type: SCRAPER_INPUT.type,
    discover_by: SCRAPER_INPUT.discover_by,
    include_errors: SCRAPER_INPUT.include_errors,
    format: {
      const: "json",
      description:
        "A JSON array, and not the NDJSON that is Bright Data's default.",
    },
  },
  body: {
    type: "object",
    properties: {
      input: SCRAPER_INPUT.input,
      limit_per_input: SCRAPER_INPUT.limit_per_input,
      custom_output_fields: SCRAPER_INPUT.custom_output_fields,
    },
    required: ["input"],
  },
  required: ["dataset_id", "format"],
});

const scrape: OperationDefinition = {
  name: "scrape",
  meta: {
    summary:
      "Run a pre-built scraper on a page or a search and get its records at once, for a run that takes under a minute.",
    description:
      "Runs the scraper `dataset_id` (LinkedIn profiles, Instagram posts, Amazon products, Google Maps places, ...) with `input` and answers with its records as a JSON array. A run that takes more than a minute answers 202 with a `snapshot_id` instead: follow it with `scrape-progress` and `download-scrape-snapshot`, or start a run that is expected to be long with `trigger-collection`. Find the `dataset_id` and the input of a scraper with `list-scrapers`.",
    notes: [
      "A run is charged to the team's Bright Data account at the price of the scraper, by record.",
    ],
    group: "Scrapers",
  },
  examples: [
    {
      input: {
        // A scraper that is not an operation of its own: the one that has one is run as that.
        query: { dataset_id: "gd_lvz1rbj81afv3m6n5y", format: "json" },
        body: {
          input: [
            {
              url: "https://www.quora.com/What-is-the-best-way-to-learn-programming",
            },
          ],
        },
      },
    },
  ],
  effect: "write",
  input: scraperInput,
  request: { method: "POST", path: "/datasets/v3/scrape" },
};

const trigger: OperationDefinition = {
  name: "trigger-collection",
  meta: {
    summary:
      "Start a pre-built scraper as a long collection, and read its snapshot when it is done.",
    description:
      "Starts the scraper `dataset_id` with `input` and answers with the `snapshot_id` of the collection. Ask `scrape-progress` for it until its status is `ready`, then read the records with `download-scrape-snapshot` (with `format` `json`). Use it for many inputs, a discovery with a limit or a scraper that takes minutes. For a few inputs and a run under a minute, `scrape` answers at once.",
    notes: [
      "Starting is not charged: the records are charged to the team's Bright Data account at the price of the scraper, by record, when `download-scrape-snapshot` returns them, and a snapshot that is downloaded again is charged again.",
    ],
    group: "Scrapers",
  },
  examples: [
    {
      input: {
        // A scraper that is not an operation of its own: the one that has one is run as that.
        query: { dataset_id: "gd_lvz1rbj81afv3m6n5y", format: "json" },
        body: {
          input: [
            {
              url: "https://www.quora.com/What-is-the-best-way-to-learn-programming",
            },
          ],
        },
      },
    },
  ],
  effect: "write",
  input: scraperInput,
  request: { method: "POST", path: "/datasets/v3/trigger" },
};

const unlock: OperationDefinition = {
  name: "unlock-url",
  meta: {
    summary:
      "Fetch a web page, or a search engine's results, past anti-bot blocks, as HTML, markdown or JSON.",
    description:
      "Fetches `url` through the Bright Data zone `zone` (a Web Unlocker zone for a page, a SERP zone for a search page such as `https://www.google.com/search?q=...&brd_json=1`, which answers parsed) and answers with `{ status_code, headers, body }`. `data_format: markdown` turns the page into markdown, `country` picks where it is fetched from, and `render` forces a browser for a page that needs JavaScript.",
    notes: [
      "`zone` is one that the team made at Bright Data (for example `web_unlocker1`); it is not created here.",
      "A request is charged to the team's Bright Data account by what it takes.",
    ],
    group: "Unlocker",
  },
  examples: [
    {
      input: {
        body: {
          zone: "web_unlocker1",
          url: "https://example.com",
          format: "json",
        },
      },
    },
    {
      input: {
        body: {
          zone: "web_unlocker1",
          url: "https://example.com",
          format: "json",
          data_format: "markdown",
          country: "us",
        },
      },
    },
  ],
  effect: "read",
  input: parameters({
    body: {
      type: "object",
      properties: {
        zone: { type: "string", minLength: 1 },
        url: { type: "string", minLength: 8, maxLength: 8192 },
        format: {
          const: "json",
          description:
            "JSON, so that the page is a string in `body` and not the answer itself.",
        },
        data_format: { enum: ["markdown", "screenshot"] },
        country: { type: "string", minLength: 2, maxLength: 2 },
        render: { enum: ["true", "false"] },
      },
      required: ["zone", "url", "format"],
    },
  }),
  request: { method: "POST", path: "/request" },
};

// What a run costs is a number of records, at a price for each (Bright Data's pricing page, read
// 2026-11-17), and Bright Data says nothing of what a request cost, so the records are counted. The
// records are counted where the call delivers them. `scrape` answers with them when the run is
// quick, and is charged for them then. A run that is not (it answers 202 with a `snapshot_id`, as the
// recorded run of one profile did) and `trigger-collection` are not charged when they start: the
// records are charged when `download-scrape-snapshot` returns them, so a snapshot that is downloaded
// again is charged again. A record that is an error (`error_code`, or a stub with only `timestamp`
// and `input`, for an input that found nothing) is not billed by Bright Data and is not counted.
// What a call may come to: a run is held at the inputs times `limit_per_input`, or 100 for each input
// when that is not given, and a scraper that discovers what to collect and is given no
// `limit_per_input` has no bound and is not sold from a deployment's account (it would be collected
// at the deployment's cost whatever is downloaded); a download is held at its `batch_size`, or 1,000
// records, and a download of more records than that is charged them all. Reading the progress is
// free. A run that is started and never downloaded is for the deployment.
const PER_INPUT = 100;
const DOWNLOAD_HELD = 1000;

const askedOf = (input: Input): { items: number; limit?: number } => {
  const body = bodyOf(input);
  const items = Array.isArray(body.input) ? body.input.length : 1;
  return typeof body.limit_per_input === "number"
    ? { items, limit: body.limit_per_input }
    : { items };
};

/** The records of an answer that Bright Data bills: not the ones that are errors or found nothing. */
const billed = (records: readonly unknown[]): number =>
  records.filter((record) => {
    if (record === null || typeof record !== "object" || Array.isArray(record))
      return true;
    const keys = Object.keys(record);
    return (
      !keys.includes("error_code") &&
      !(
        keys.length > 0 &&
        keys.every((key) => key === "timestamp" || key === "input")
      )
    );
  }).length;

const delivered = ({ response }: Answered): number | null => {
  if (response.status < 200 || response.status >= 300) return null;
  return Array.isArray(response.body) ? billed(response.body) : 0;
};

const runOf = (operation: OperationDefinition): UsageDefinition => ({
  meters: {
    records: {
      estimate: (input: Input) => {
        const { items, limit } = askedOf(input);
        if (limit !== undefined) return items * limit;
        return operation.name.includes("discover") ||
          at(input.query, "type") === "discover_new"
          ? null
          : items * PER_INPUT;
      },
      count: delivered,
    },
  },
});

const DOWNLOAD: UsageDefinition = {
  meters: {
    records: {
      estimate: (input: Input) => {
        const size = at(input.query, "batch_size");
        return typeof size === "number" ? size : DOWNLOAD_HELD;
      },
      count: delivered,
    },
  },
};

const FREE: UsageDefinition = { meters: {} };

const AMAZON_HOSTS: Readonly<Record<string, string>> = {
  US: "amazon.com",
  GB: "amazon.co.uk",
  UK: "amazon.co.uk",
  DE: "amazon.de",
  FR: "amazon.fr",
  IT: "amazon.it",
  ES: "amazon.es",
  JP: "amazon.co.jp",
  CA: "amazon.ca",
  AU: "amazon.com.au",
  IN: "amazon.in",
  MX: "amazon.com.mx",
  BR: "amazon.com.br",
  NL: "amazon.nl",
  SE: "amazon.se",
  PL: "amazon.pl",
  BE: "amazon.com.be",
  SG: "amazon.sg",
  AE: "amazon.ae",
  SA: "amazon.sa",
  EG: "amazon.eg",
  TR: "amazon.com.tr",
  ZA: "amazon.co.za",
};

function amazonHostOf(country: Json | undefined): string | Declined {
  const code =
    typeof country === "string" && country.trim() !== ""
      ? country.trim().toUpperCase()
      : "US";
  const host = AMAZON_HOSTS[code];
  if (host === undefined) {
    return decline(`does not cover Amazon marketplace ${code}`, "country");
  }
  return host;
}

const SCRAPE_ASYNC: NonNullable<OperationDefinition["async"]> = {
  task: ({ response }) => {
    const id = at(response.body, "snapshot_id");
    return typeof id === "string" ? id : null;
  },
  poll: {
    operation: "scrape-progress",
    input: ({ task }) => ({ path: { snapshot_id: task } }),
  },
  state: ({ response }) => {
    const status = at(response.body, "status");
    return typeof status === "string" ? status : null;
  },
  succeeded: ["ready"],
  failed: ["failed"],
  result: {
    operation: "download-scrape-snapshot",
    input: ({ task }) => ({
      path: { snapshot_id: task },
      query: { format: "json" },
    }),
  },
  interval: 5,
};

const validRecords = (body: Json): Json[] =>
  Array.isArray(body)
    ? body.filter((record) => {
        if (
          record === null ||
          typeof record !== "object" ||
          Array.isArray(record)
        )
          return false;
        const keys = Object.keys(record);
        return (
          !keys.includes("error_code") &&
          !(
            keys.length > 0 &&
            keys.every((key) => key === "timestamp" || key === "input")
          )
        );
      })
    : [];

const hasErrorRecord = (body: Json): boolean =>
  Array.isArray(body) &&
  body.some(
    (record) =>
      record !== null &&
      typeof record === "object" &&
      !Array.isArray(record) &&
      "error_code" in record,
  );

const amazonFailure: NonNullable<OperationDefinition["failure"]> = ({
  response,
}) =>
  response.status === 200 &&
  validRecords(response.body).length === 0 &&
  hasErrorRecord(response.body)
    ? "provider_unavailable"
    : undefined;

const asTrigger = (operation: OperationDefinition): OperationDefinition => ({
  ...operation,
  ...(operation.meta === undefined
    ? {}
    : {
        meta: {
          ...operation.meta,
          description: operation.meta.description
            .replaceAll("/datasets/v3/scrape", "/datasets/v3/trigger")
            .replace(
              /and answers with its records as a JSON array\. A run that takes more than a minute answers 202 with a `snapshot_id` instead: follow it with `scrape-progress` and `download-scrape-snapshot`\./,
              "and answers immediately with a `snapshot_id`: follow it with `scrape-progress` until `ready`, then fetch the JSON records with `download-scrape-snapshot`.",
            ),
        },
      }),
  // Submit via /trigger (<1s snapshot_id) rather than /scrape (60s inline window) so
  // capability execution enters pending polling cleanly without hitting submit timeouts.
  request: { ...operation.request, path: "/datasets/v3/trigger" },
});

const amazonServed = (operation: OperationDefinition): OperationDefinition => {
  if (operation.name === "amazon-products-collect-by-url") {
    return {
      ...asTrigger(operation),
      effect: "read",
      async: SCRAPE_ASYNC,
      failure: amazonFailure,
      noResult: {
        when: ({ response }) =>
          response.status === 200 &&
          Array.isArray(response.body) &&
          !filled(at(validRecords(response.body)[0], "title")),
      },
      capability: {
        name: "amazon.product.get",
        input: (asked) => {
          const host = amazonHostOf(asked.country);
          if (host instanceof Declined) return host;
          return {
            body: {
              input: [{ url: `https://www.${host}/dp/${asked.asin}` }],
              limit_per_input: 1,
            },
          };
        },
        output: ({ input, response }) => {
          const item = validRecords(response.body)[0];
          const asin = textOf(at(item, "asin")) ?? String(input.asin);
          const host = amazonHostOf(input.country);
          const fallbackHost = host instanceof Declined ? "amazon.com" : host;
          return {
            asin,
            title: textOf(at(item, "title")),
            url:
              textOf(at(item, "url")) ??
              `https://www.${fallbackHost}/dp/${asin}`,
            brand: textOf(at(item, "brand")),
            price: num(at(item, "final_price")),
            currency: textOf(at(item, "currency")),
            rating: num(at(item, "rating")),
            ratings_count: wholeOf(at(item, "reviews_count")),
            image_url: textOf(at(item, "image_url")),
          };
        },
      },
    };
  }
  if (operation.name === "amazon-products-search-collect-by-url") {
    return {
      ...asTrigger(operation),
      effect: "read",
      async: SCRAPE_ASYNC,
      failure: amazonFailure,
      noResult: {
        when: ({ response }) =>
          response.status === 200 &&
          Array.isArray(response.body) &&
          validRecords(response.body).length === 0,
      },
      capability: {
        name: "amazon.products.search",
        input: (asked) => {
          const host = amazonHostOf(asked.country);
          if (host instanceof Declined) return host;
          return {
            body: {
              input: [
                {
                  keyword: asked.query,
                  url: `https://www.${host}`,
                  pages_to_search: 1,
                },
              ],
              limit_per_input:
                typeof asked.limit === "number" ? asked.limit : 20,
            },
          };
        },
        output: ({ input, response }) => {
          const host = amazonHostOf(input.country);
          const fallbackHost = host instanceof Declined ? "amazon.com" : host;
          return {
            products: entries(
              validRecords(response.body),
              (item) => {
                const asin = textOf(at(item, "asin"));
                const bought = wholeOf(at(item, "bought_past_month"));
                const badge = textOf(at(item, "badge"));
                return {
                  asin,
                  title: textOf(at(item, "name")),
                  url:
                    textOf(at(item, "url")) ??
                    (asin === undefined
                      ? undefined
                      : `https://www.${fallbackHost}/dp/${asin}`),
                  price: num(at(item, "final_price")),
                  currency: textOf(at(item, "currency")),
                  rating: num(at(item, "rating")),
                  ratings_count: wholeOf(at(item, "num_ratings")),
                  bought_past_month:
                    bought !== undefined && bought > 0
                      ? String(bought)
                      : undefined,
                  is_best_seller:
                    badge !== undefined && /best seller/i.test(badge)
                      ? true
                      : undefined,
                  image_url: textOf(at(item, "image")),
                };
              },
              ["asin", "title", "url"],
            ),
          };
        },
      },
    };
  }
  if (operation.name === "amazon-sellers-info-collect-by-url") {
    return {
      ...asTrigger(operation),
      effect: "read",
      async: SCRAPE_ASYNC,
      failure: amazonFailure,
      noResult: {
        when: ({ response }) =>
          response.status === 200 &&
          Array.isArray(response.body) &&
          !filled(at(validRecords(response.body)[0], "seller_name")),
      },
      capability: {
        name: "amazon.seller.get",
        input: (asked) => {
          const host = amazonHostOf(asked.country);
          if (host instanceof Declined) return host;
          return {
            body: {
              input: [
                { url: `https://www.${host}/sp?seller=${asked.seller_id}` },
              ],
              limit_per_input: 1,
            },
          };
        },
        output: ({ input, response }) => {
          const item = validRecords(response.body)[0];
          const sellerId =
            textOf(at(item, "seller_id")) ?? String(input.seller_id);
          const host = amazonHostOf(input.country);
          const fallbackHost = host instanceof Declined ? "amazon.com" : host;
          const starsText = textOf(at(item, "stars"));
          const starsMatch =
            starsText === undefined ? null : /^(\d+(?:\.\d+)?)/.exec(starsText);
          const rating =
            starsMatch?.[1] === undefined
              ? undefined
              : num(Number(starsMatch[1]));
          const posText = textOf(at(item, "rating_positive"));
          const posMatch =
            posText === undefined ? null : /^(\d+)%/.exec(posText.trim());
          const positivePercentage =
            posMatch?.[1] === undefined
              ? undefined
              : wholeOf(Number(posMatch[1]));
          const description = textOf(at(item, "description"))?.replace(
            /\r\.?$/,
            "",
          );
          return {
            seller_id: sellerId,
            name: textOf(at(item, "seller_name")),
            url:
              textOf(at(item, "url")) ??
              `https://www.${fallbackHost}/sp?seller=${sellerId}`,
            about: description,
            rating,
            ratings_count:
              wholeOf(at(item, "rating_count_lifetime")) ??
              wholeOf(at(item, "rating_count")),
            positive_percentage: positivePercentage,
            phone: textOf(at(item, "seller_phone_number")),
            business_name:
              textOf(at(item, "business_name")) ??
              textOf(at(item, "buisness_name")),
            business_address:
              textOf(at(item, "business_address")) ??
              textOf(at(item, "buisness_address")),
          };
        },
      },
    };
  }
  return operation;
};

const metered = (operation: OperationDefinition): OperationDefinition => {
  const served = amazonServed(operation);
  if (served.name === "download-scrape-snapshot")
    return { ...served, usage: DOWNLOAD };
  if (served.name === "scrape-progress") return { ...served, usage: FREE };
  return served.request.path === "/datasets/v3/scrape" ||
    served.request.path === "/datasets/v3/trigger"
    ? { ...served, usage: runOf(served) }
    : served;
};

export const brightData: ProviderDefinition = {
  name: "bright-data",
  meta: {
    title: "Bright Data",
    topics: ["web", "social", "ecommerce"],
    kind: "data",
    logo,
    summary:
      "Pre-built scrapers for LinkedIn, Instagram, TikTok, Amazon and 1,000 more sites, and a page fetcher that gets past blocks.",
    homepage: "https://brightdata.com",
    documentation: "https://docs.brightdata.com",
    ask: [
      {
        say: "Find Bright Data's pre-built scrapers for instagram.com.",
        operation: "list-scrapers",
        sample: sampleOf(listScrapersFixture),
        reply:
          "## Bright Data scrapers for `instagram.com`\n\n| Dataset ID | Scraper | Coverage | Description |\n|---|---|---|---|\n| `gd_l1vikfch901nx3by4` | **Instagram - Profiles** | **620M profiles** | Full business and personal Instagram profile metadata, engagement metrics, and recent posts |\n\nUse `instagram-profiles-collect-by-url` with profile URLs to run this dataset.\n\nWant me to search Bright Data's catalog for LinkedIn, Amazon, or TikTok scrapers?",
      },
      {
        say: "Scrape the @instagram profile into structured JSON.",
        operation: "instagram-profiles-collect-by-url",
        sample: sampleOf(scrapeFixture),
        reply:
          "## Instagram scrape queued\n\n| Field | Value |\n|---|---|\n| **Target URL** | `https://www.instagram.com/instagram/` |\n| **Dataset** | `gd_l1vikfch901nx3by4` (Instagram - Profiles) |\n| **Status** | `202 Accepted` (in progress) |\n| **Snapshot ID** | `sd_mwk3siv02lzg9hvzlp` |\n\nBecause collection exceeded the inline window, Bright Data returned a snapshot ID for polling via `scrape-progress` and downloading via `download-scrape-snapshot`.\n\nWant me to fetch the completed snapshot records now?",
      },
      {
        say: "Download the completed Bright Data scrape snapshot sd_mwk3siv02lzg9hvzlp.",
        operation: "download-scrape-snapshot",
      },
    ],
    limits: [
      "What runs is charged to the team's Bright Data account; the first 5,000 credits of a month are free.",
      "A page behind a login, and what needs a person to solve a puzzle, is not reached.",
    ],
    keySource: {
      url: "https://brightdata.com/cp/setting/users",
      steps: [
        "Sign in to Bright Data and open Account settings, then Users.",
        "Create an API key and copy it.",
      ],
    },
  },
  hosts: ["https://api.brightdata.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: [
    scrape,
    trigger,
    unlock,
    ...operationsOf(generated),
    ...scrapers.map(scraperOperation),
  ].map(metered),
};
