import {
  type Answered,
  at,
  filled,
  type Input,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf, parameters } from "../input";
import { operationsOf } from "../openapi";
import { entries, pageOf, pagesOf } from "../serve";
import { generated } from "./generated";
import { logo } from "./logo";

// Firecrawl turns web pages into clean markdown or structured data, and searches the web with
// the pages' content. A call is metered in Firecrawl's credits (see `perPage` below), which is what
// a deployment that sells it holds and charges, and what a team's own connection takes from its plan.
//
// Written from Firecrawl's OpenAPI document (firecrawl/firecrawl, apps/api/openapi.json, API v2)
// and checked against what was recorded (fixtures/): an invalid key is HTTP 401, which the engine
// reads as a refused credential by default; a scrape, a search with and without pages read, a
// search that finds nothing (a 200 with `creditsUsed` 0), a map, and a crawl, a batch scrape and an
// extraction each with the status that is read later. Firecrawl has a keyless free tier for scrape
// and search (not for map), but it refuses addresses that look like a VPN, a proxy or a datacenter
// with a 403 that asks for a key, which is what a deployment's requests are, so these operations
// ask for a key. A page that cannot be reached is a 200 with `success: false` and a code, which is
// read as no result and costs nothing.
// Scrape, search and map are written by hand,
// with the capabilities they serve. The rest are the document's own operations (see generate.ts),
// read as a team's import of it is: crawls, batch scrapes, extractions and agent runs, which run
// for a while and are read by their own status operations; the browser sessions (`interact`),
// which keep state until they are deleted; monitors; and the specialised searches (research
// papers, developer sources, government sources). Not here: the team's usage, activity and
// settings, the feedback that goes to Firecrawl, the questions put to its support agent, and the
// parsing of an uploaded file, whose body is not JSON.
//
// Taken from the document and not seen: 402 is the plan's credits, which is not a refused key and
// not a retry that helps, so it is left as the provider's rejection, and 429 is the rate limit.

/**
 * Firecrawl's credits, as its billing page says them. A page that is returned is 1 credit; a format
 * that asks a model (`json`, `summary`, `question`, `query`, `highlights`, `audio`, `video`), the
 * check for a prompt injection and the redaction of personal data are 4 more each, and zero data
 * retention is 1 more. A page of LinkedIn is the credits of the provider that answers it (10 to 40)
 * and a page of X is 30. A page of a PDF is 1 more for each of its pages, which a call does not say
 * before it is read, so a hold does not cover it.
 */
const MODEL_FORMATS = new Set([
  "json",
  "summary",
  "question",
  "query",
  "highlights",
  "audio",
  "video",
]);

const objectOf = (value: unknown): Readonly<Record<string, unknown>> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : {};

/** The credits one page costs with the options asked for: the most it can cost. */
const perPage = (options: Readonly<Record<string, unknown>>): number => {
  const formats = Array.isArray(options.formats) ? options.formats : [];
  const models = formats.filter((format) =>
    MODEL_FORMATS.has(
      typeof format === "string" ? format : String(objectOf(format).type),
    ),
  ).length;
  return (
    1 +
    4 * models +
    (options.checkPromptInjection === true ? 4 : 0) +
    (options.redactPII === true ? 4 : 0) +
    (options.zeroDataRetention === true ? 1 : 0)
  );
};

const bodyField = (input: Input, name: string): unknown => bodyOf(input)[name];

/** The credits that a page of this address costs at the most. */
const addressCredits = (address: unknown): number => {
  const host = (() => {
    try {
      return new URL(String(address)).hostname.toLowerCase();
    } catch {
      return "";
    }
  })();
  if (/(^|\.)linkedin\.com$/.test(host)) return 40;
  if (/(^|\.)(x|twitter)\.com$/.test(host)) return 30;
  return 1;
};

/** What Firecrawl says a call took, at `path` of the answer. */
const said =
  (...path: string[]) =>
  ({ response }: Answered): number | null => {
    const credits = at(response.body, ...path);
    return typeof credits === "number" ? credits : null;
  };

const credits = (
  estimate: (input: Input) => number | null,
  count: (answered: Answered) => number | null,
): UsageDefinition => ({ meters: { credits: { estimate, count } } });

/** A call that reads what an earlier call started, which costs nothing. */
const FREE: UsageDefinition = { meters: {} };

const SCRAPE_USAGE = credits(
  (input) =>
    perPage(bodyOf(input)) - 1 + addressCredits(bodyField(input, "url")),
  said("data", "metadata", "creditsUsed"),
);

/** A search: 2 credits for each 10 results of a source, and the pages it reads for the results. */
const SEARCH_USAGE = credits((input) => {
  const limit = Number(bodyField(input, "limit") ?? 10);
  const sources = Array.isArray(bodyField(input, "sources"))
    ? (bodyField(input, "sources") as unknown[]).length
    : 1;
  const scraped = objectOf(bodyField(input, "scrapeOptions"));
  return (
    sources *
    (2 * Math.ceil(limit / 10) +
      (Object.keys(scraped).length === 0 ? 0 : limit * perPage(scraped)))
  );
}, said("creditsUsed"));

/** A map is 1 credit. */
const MAP_USAGE = credits(
  () => 1,
  () => 1,
);

/**
 * A crawl or a batch scrape bills each page as it is done, and says how many in the status that is
 * read later, not when it is started. So it is held and charged when it is started, for the most
 * it can come to: a page for each address of a batch, or for each of a crawl's `limit`. A crawl
 * with no `limit` is 10,000 pages, which is no bound a team would pay in advance: it is refused.
 */
const crawlPages = (input: Input): number | null => {
  const limit = bodyField(input, "limit");
  return typeof limit === "number" ? limit : null;
};
const batchPages = (input: Input): number => {
  const urls = bodyField(input, "urls");
  return Array.isArray(urls) ? urls.length : 0;
};
const started = (pages: (input: Input) => number | null) => {
  const total = (input: Input): number | null => {
    const count = pages(input);
    if (count === null) return null;
    const body = bodyOf(input);
    return count * perPage({ ...objectOf(body.scrapeOptions), ...body });
  };
  return credits(total, ({ input }) => total(input));
};

/** What a team that has the id of a task can do with it: read it, for nothing. */
const TASKS: Readonly<Record<string, Partial<OperationDefinition>>> = {
  crawl: { usage: started(crawlPages) },
  "batch-scrape": { usage: started(batchPages) },
  "get-scrape-status": { usage: FREE },
  "get-crawl-status": { usage: FREE },
  "get-crawl-errors": { usage: FREE },
  "get-batch-scrape-status": { usage: FREE },
  "get-batch-scrape-errors": { usage: FREE },
};

const SCRAPE_OPTIONS = {
  formats: {
    type: "array",
    items: { enum: ["markdown", "html", "rawHtml", "links", "summary"] },
    minItems: 1,
  },
  onlyMainContent: { type: "boolean" },
  includeTags: { type: "array", items: { type: "string", minLength: 1 } },
  excludeTags: { type: "array", items: { type: "string", minLength: 1 } },
  maxAge: { type: "integer", minimum: 0 },
  waitFor: { type: "integer", minimum: 0, maximum: 60000 },
  mobile: { type: "boolean" },
  timeout: { type: "integer", minimum: 1000, maximum: 300000 },
  proxy: { enum: ["basic", "enhanced", "auto"] },
} as const;

const SEARCH_PROPERTIES = {
  query: { type: "string", minLength: 1 },
  limit: { type: "integer", minimum: 1, maximum: 100 },
  sources: {
    type: "array",
    items: { enum: ["web", "images", "news"] },
    minItems: 1,
  },
  includeDomains: { type: "array", items: { type: "string", minLength: 1 } },
  excludeDomains: { type: "array", items: { type: "string", minLength: 1 } },
  tbs: { type: "string", minLength: 1 },
  location: { type: "string", minLength: 1 },
  country: { type: "string", minLength: 2, maxLength: 2 },
  safe: { type: "boolean" },
  scrapeOptions: {
    type: "object",
    properties: SCRAPE_OPTIONS,
    additionalProperties: false,
  },
} as const;

const SCRAPE_PROPERTIES = {
  url: { type: "string", minLength: 4 },
  ...SCRAPE_OPTIONS,
  location: {
    type: "object",
    properties: {
      country: { type: "string", minLength: 2, maxLength: 2 },
      languages: { type: "array", items: { type: "string", minLength: 2 } },
    },
    additionalProperties: false,
  },
} as const;

const MAP_PROPERTIES = {
  url: { type: "string", minLength: 4 },
  search: { type: "string", minLength: 1 },
  sitemap: { enum: ["skip", "include", "only"] },
  includeSubdomains: { type: "boolean" },
  ignoreQueryParameters: { type: "boolean" },
  ignoreCache: { type: "boolean" },
  limit: { type: "integer", minimum: 1, maximum: 100000 },
} as const;

export const firecrawl: ProviderDefinition = {
  name: "firecrawl",
  meta: {
    title: "Firecrawl",
    topics: ["web"],
    kind: "data",
    logo,
    summary: "Scrape web pages into clean markdown, and search the web.",
    homepage: "https://www.firecrawl.dev",
    ask: [
      {
        say: "Turn https://example.com into markdown.",
        operation: "scrape",
        sample: {
          input: { body: { url: "https://example.com" } },
          body: {
            data: {
              markdown:
                "# Example Domain\n\nThis domain is for use in documentation examples without needing permission. This is not a service; avoid relying on it for testing and monitoring purposes.\n\n[Learn more](https://iana.org/domains/example)",
              metadata: {
                title: "Example Domain",
                statusCode: 200,
                sourceURL: "https://example.com",
              },
            },
          },
        },
        reply:
          "## example.com as markdown\n\nThe page was read without problems (status 200):\n\n- A heading: **Example Domain**\n- A paragraph: the domain is for documentation examples without needing permission, and it is not a service to rely on for testing or monitoring\n- A link, **Learn more**, to iana.org/domains/example\n\nWant me to scrape another page, or save this to a file?",
      },
      {
        say: "List the pages of docs.firecrawl.dev.",
        operation: "map",
        sample: {
          input: { body: { url: "https://docs.firecrawl.dev", limit: 20 } },
          body: {
            links: [
              {
                url: "https://docs.firecrawl.dev/introduction",
                title: "Introduction | Firecrawl",
              },
              {
                url: "https://docs.firecrawl.dev/features/scrape",
                title: "Scrape | Firecrawl",
              },
              {
                url: "https://docs.firecrawl.dev/features/crawl",
                title: "Crawl | Firecrawl",
              },
              {
                url: "https://docs.firecrawl.dev/api-reference/endpoint/map",
                title: "Map | Firecrawl",
              },
            ],
          },
        },
        reply:
          "## Pages of docs.firecrawl.dev\n\n| Page | Address |\n|---|---|\n| **Introduction** | /introduction |\n| **Scrape** | /features/scrape |\n| **Crawl** | /features/crawl |\n| **Map** | /api-reference/endpoint/map |\n\nWant me to read any of these and summarize it?",
      },
    ],
    keySource: {
      url: "https://www.firecrawl.dev/app/api-keys",
      steps: [
        "Sign in to Firecrawl and open the API keys page.",
        "Copy your API key, which begins with fc-.",
      ],
    },
  },
  hosts: ["https://api.firecrawl.dev"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: [
    {
      name: "scrape",
      meta: {
        group: "Scrapes",
        summary:
          "A web page as clean markdown, or as the other formats asked for.",
        description:
          "Reads the page at `url`, with its JavaScript run, and returns it in each of the `formats` asked for: `markdown` (the default), `html`, `rawHtml`, `links` or `summary`. `onlyMainContent` (on by default) leaves out the navigation and footers; `includeTags` and `excludeTags` pick parts of the page. `maxAge` accepts a copy that is no older than that many milliseconds (two days by default), `waitFor` waits that long for the page to load, `mobile` reads it as a phone would, `location` reads it from a country, and `proxy` is `basic`, `enhanced` or `auto`. The answer has the formats in `data` and the page's metadata, such as its title and status code, in `data.metadata`.",
        notes: [
          "Firecrawl takes credits from the team's own plan, more for the `enhanced` proxy and for the `summary` format.",
          "A page that cannot be reached is Firecrawl's error, not an answer with nothing in it.",
        ],
      },
      examples: [
        { input: { body: { url: "https://example.com" } } },
        {
          input: {
            body: {
              url: "https://example.com",
              formats: ["markdown", "links"],
              onlyMainContent: false,
              maxAge: 0,
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: SCRAPE_PROPERTIES,
          required: ["url"],
        },
      }),
      capability: {
        name: "web.page.read",
        input: (asked) => ({ body: { url: asked.url } }),
        output: ({ response }) => ({
          content: at(response.body, "data", "markdown"),
        }),
      },
      // A page with no content is a 200 with no markdown.
      noResult: {
        when: ({ response }) =>
          response.status === 200 &&
          !filled(at(response.body, "data", "markdown")),
      },
      output: {
        type: "object",
        properties: {
          data: {
            type: "object",
            properties: {
              markdown: { type: "string" },
              html: { type: "string" },
              links: { type: "array", items: { type: "string" } },
              metadata: { type: "object" },
            },
          },
        },
        required: ["data"],
      },
      usage: SCRAPE_USAGE,
      request: { method: "POST", path: "/v2/scrape" },
    },
    {
      name: "search",
      meta: {
        group: "Search",
        summary:
          "Web search results, optionally with the content of each page.",
        description:
          "Searches the web and returns the results in `data.web` (title, address and a description of each), and `data.news` and `data.images` when `sources` asks for them. `limit` is how many for each source. `includeDomains` and `excludeDomains` are hostnames; `tbs` bounds the time (`qdr:d` for the last day, `qdr:w` the week, `qdr:m` the month, `qdr:y` the year), and `location` and `country` set where the search is made from. Give `scrapeOptions` to scrape each result as `scrape` would and bring back its markdown in the same request.",
        notes: [
          "Firecrawl takes credits from the team's own plan for the search, and more for each page scraped.",
        ],
      },
      examples: [
        {
          input: {
            body: { query: "open source web scraping tools", limit: 5 },
          },
        },
        {
          input: {
            body: {
              query: "open source web scraping tools",
              limit: 3,
              tbs: "qdr:m",
              scrapeOptions: { formats: ["markdown"] },
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: SEARCH_PROPERTIES,
          required: ["query"],
        },
      }),
      capability: {
        name: "web.search",
        input: (asked) => ({
          body: { query: asked.query, limit: asked.limit },
        }),
        output: ({ response }) => ({
          results: pagesOf(at(response.body, "data", "web"), {
            url: "url",
            title: "title",
            snippet: ["description"],
          }),
        }),
      },
      // A search that finds nothing is a 200 with no `web` results.
      noResult: {
        when: ({ response }) =>
          response.status === 200 &&
          ["web", "news", "images"].every(
            (kind) => !filled(at(response.body, "data", kind)),
          ),
      },
      output: {
        type: "object",
        properties: {
          data: {
            type: "object",
            properties: {
              web: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    url: { type: "string" },
                    title: { type: "string" },
                    description: { type: "string" },
                  },
                  required: ["url"],
                },
              },
            },
          },
        },
        required: ["data"],
      },
      usage: SEARCH_USAGE,
      request: { method: "POST", path: "/v2/search" },
    },
    {
      name: "map",
      meta: {
        group: "Scrapes",
        summary: "The addresses of a website, from its sitemap and its links.",
        description:
          "Returns the addresses Firecrawl knows for the site at `url`, each with its title and description when it has them, without their content. `search` orders them by relevance to a word. `sitemap` is `include` (the default), `skip` or `only`. `includeSubdomains` and `ignoreQueryParameters` shape the list, `ignoreCache` bypasses the sitemap Firecrawl kept for up to a week, and `limit` bounds how many come back.",
        notes: ["Firecrawl takes credits from the team's own plan."],
      },
      examples: [
        { input: { body: { url: "https://docs.firecrawl.dev", limit: 20 } } },
        {
          input: { body: { url: "https://docs.firecrawl.dev", search: "api" } },
        },
      ],
      effect: "read",
      input: parameters({
        body: { type: "object", properties: MAP_PROPERTIES, required: ["url"] },
      }),
      noResult: {
        when: ({ response }) => {
          const links = at(response.body, "links");
          return (
            response.status === 200 &&
            Array.isArray(links) &&
            links.length === 0
          );
        },
      },
      output: {
        type: "object",
        properties: {
          links: {
            type: "array",
            items: {
              type: "object",
              properties: {
                url: { type: "string" },
                title: { type: "string" },
                description: { type: "string" },
              },
              required: ["url"],
            },
          },
        },
        required: ["links"],
      },
      capability: {
        name: "web.site.urls",
        input: (asked) => ({
          body: { url: asked.url, limit: asked.limit ?? 100 },
        }),
        output: ({ response }) => ({
          urls: entries(at(response.body, "links"), pageOf),
        }),
      },
      usage: MAP_USAGE,
      request: { method: "POST", path: "/v2/map" },
    },
    ...operationsOf(generated).map((operation) => ({
      ...operation,
      ...TASKS[operation.name],
    })),
  ],
};
