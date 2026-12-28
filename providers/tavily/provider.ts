import {
  type Answered,
  at,
  type Input,
  type NoResultRule,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf, parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, pageOf, pagesOf } from "../serve";
import extractFixture from "./fixtures/extract.json" with { type: "json" };
import searchFixture from "./fixtures/search.json" with { type: "json" };
import { logo } from "./logo";

// Tavily is a search engine made for agents: it returns ranked pages with the part of each that
// answers the query. What a call takes is in credits, by the rules of Tavily's pricing page and
// not by what a response says: a response says it only when asked (`include_usage`), and the
// request is the caller's. A search takes one credit, two at `advanced` depth, whatever else it
// asks for (an answer, the raw content and 20 results were tried). An extraction takes one credit
// for every five pages it read, two at `advanced` depth. A map takes one for every ten pages it
// found, two with `instructions`. A crawl takes the sum of a map and an extraction. Tavily keeps
// the fractions and says a whole credit when they add up to one, so a response says a number
// either side of the fraction (21 pages of a map are 2.1 credits and it said 2, and one page with
// instructions is 0.2 and it said 1 after a call had left a part over): the count here is the
// fraction, so that what is charged over many calls is what Tavily took. Recorded with
// `include_usage`, so each recording says what Tavily took.
//
// Written from Tavily's OpenAPI documents (docs.tavily.com/documentation/api-reference) and
// checked against what could be recorded (fixtures/): an invalid key is HTTP 401, which the engine
// reads as a refused credential by default, and the daily limit of keyless use is HTTP 429, read
// as the rate limit. No success was seen. Tavily's keyless mode (`X-Tavily-Access-Mode: keyless`,
// for search and extract) had reached its daily limit when this was written, from one address,
// and a deployment's requests leave from addresses it shares, so these operations ask for a key
// instead of relying on it. The shapes of the results, and of a search that finds nothing (taken
// to be a 200 with an empty `results`), are the documents'. `record.ts` records them when
// TAVILY_API_KEY is set. Not here: the research task (it runs for a while and is polled), and the
// account's usage and key management.
//
// Taken from the documents and not seen: 432, 433 and 434 are the plan's and the pay-as-you-go
// limits, which are not a refused key and not a retry that helps, so they are left as the
// provider's rejection.

const USAGE = { type: "boolean" } as const;

const DOMAINS = {
  type: "array",
  items: { type: "string", minLength: 1 },
} as const;

/** Parameters of a request that crawls from a page, shared by map and crawl. */
const CRAWL = {
  url: { type: "string", minLength: 4 },
  instructions: { type: "string", minLength: 1 },
  max_depth: { type: "integer", minimum: 1, maximum: 5 },
  max_breadth: { type: "integer", minimum: 1, maximum: 500 },
  limit: { type: "integer", minimum: 1 },
  select_paths: DOMAINS,
  select_domains: DOMAINS,
  exclude_paths: DOMAINS,
  exclude_domains: DOMAINS,
  allow_external: { type: "boolean" },
  include_usage: USAGE,
} as const;

const MISS: NoResultRule = {
  when: ({ response }) => {
    const results = at(response.body, "results");
    return (
      response.status === 200 && Array.isArray(results) && results.length === 0
    );
  },
};

/** The size of a crawl or a map that does not name one. */
const DEFAULT_LIMIT = 50;

const bodyField = (input: Input, name: string): unknown => bodyOf(input)[name];

/** How many credits a thing costs at each depth: `advanced` is the dearer, and `basic` is the default. */
const dearer = (depth: unknown): number => (depth === "advanced" ? 2 : 1);

const succeeded = ({ response }: Answered): boolean =>
  response.status >= 200 && response.status < 300;

const countOf = (value: unknown): number =>
  Array.isArray(value) ? value.length : 0;

/** What mapping `pages` pages takes: a credit for every ten, two with instructions. */
const mapping = (pages: number, input: Input): number =>
  (pages / 10) * (bodyField(input, "instructions") === undefined ? 1 : 2);

/** What reading `pages` pages takes: a credit for every five, two at `advanced` depth. */
const extracting = (pages: number, input: Input): number =>
  (pages / 5) * dearer(bodyField(input, "extract_depth"));

const limitOf = (input: Input): number => {
  const limit = bodyField(input, "limit");
  return typeof limit === "number" ? limit : DEFAULT_LIMIT;
};

/** Metered by the credits it takes: `most` from the input, and `took` from the input and the answer. */
const metered = (
  most: (input: Input) => number,
  took: (answered: Answered) => number,
): UsageDefinition => ({
  meters: {
    credits: {
      estimate: most,
      count: (answered) => (succeeded(answered) ? took(answered) : null),
    },
  },
});

const SEARCH_USAGE = metered(
  (input) => dearer(bodyField(input, "search_depth")),
  ({ input }) => dearer(bodyField(input, "search_depth")),
);

const EXTRACT_USAGE = metered(
  (input) => extracting(countOf(bodyField(input, "urls")), input),
  ({ input, response }) =>
    extracting(countOf(at(response.body, "results")), input),
);

const MAP_USAGE = metered(
  (input) => mapping(limitOf(input), input),
  ({ input, response }) =>
    mapping(countOf(at(response.body, "results")), input),
);

const CRAWL_USAGE = metered(
  (input) => mapping(limitOf(input), input) + extracting(limitOf(input), input),
  ({ input, response }) => {
    const pages = countOf(at(response.body, "results"));
    return mapping(pages, input) + extracting(pages, input);
  },
);

const SEARCH_PROPERTIES = {
  query: { type: "string", minLength: 1 },
  search_depth: { enum: ["basic", "advanced", "fast", "ultra-fast"] },
  chunks_per_source: { type: "integer", minimum: 1, maximum: 3 },
  max_results: { type: "integer", minimum: 1, maximum: 20 },
  topic: { enum: ["general", "news", "finance"] },
  time_range: { enum: ["day", "week", "month", "year"] },
  start_date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
  end_date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
  include_answer: { type: "boolean" },
  include_raw_content: { type: "boolean" },
  include_domains: DOMAINS,
  exclude_domains: DOMAINS,
  country: { type: "string", minLength: 2 },
  language: { type: "string", minLength: 2 },
  exact_match: { type: "boolean" },
  include_usage: USAGE,
} as const;

const EXTRACT_PROPERTIES = {
  urls: {
    type: "array",
    items: { type: "string", minLength: 4 },
    minItems: 1,
    maxItems: 20,
  },
  query: { type: "string", minLength: 1 },
  chunks_per_source: { type: "integer", minimum: 1, maximum: 5 },
  extract_depth: { enum: ["basic", "advanced"] },
  format: { enum: ["markdown", "text"] },
  include_usage: USAGE,
} as const;

const PAGES = {
  type: "array",
  items: {
    type: "object",
    properties: { url: { type: "string" }, raw_content: { type: "string" } },
    required: ["url"],
  },
} as const;

export const tavily: ProviderDefinition = {
  name: "tavily",
  meta: {
    title: "Tavily",
    topics: ["web"],
    kind: "data",
    logo,
    summary: "Search the web and read pages, made for agents.",
    homepage: "https://tavily.com",
    ask: [
      {
        say: "What is the latest AI news?",
        operation: "search",
        sample: sampleOf(searchFixture),
        reply:
          "Three sources lead for “latest AI news”:\n\n- **The Wall Street Journal, Artificial Intelligence** (wsj.com/tech/ai): its AI section, where the latest item is Temasek-backed Vertex Ventures Japan investing in Heartbeats, a Tokyo-based digital trading cards company\n- **AI Magazine** (aimagazine.com): news, insights and reports; the front page covers AI-powered battery discovery, and NVIDIA, Volvo and Mercedes using AI for automated driving\n- **Yahoo Tech, AI** (tech.yahoo.com/ai): news and reviews on AI technology, machine learning and AI tools\n\nI can read any of these pages and give you the top stories.",
      },
      {
        say: "Read https://example.com and tell me what it says.",
        operation: "extract",
        sample: sampleOf(extractFixture),
        reply:
          "## Example Domain\n\nThe page says:\n\n- The domain is for use in documentation examples without needing permission\n- It is not a service, so avoid relying on it for testing and monitoring\n\nIt repeats the notice in other languages further down.\n\nWant me to read another page?",
      },
    ],
    keySource: {
      url: "https://app.tavily.com",
      steps: [
        "Sign in to Tavily and open the dashboard.",
        "Copy your API key, which begins with tvly-.",
      ],
    },
  },
  hosts: ["https://api.tavily.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: [
    {
      name: "search",
      meta: {
        summary:
          "Ranked web pages for a query, with the part of each that answers it.",
        description:
          "Searches the web and returns up to `max_results` pages: title, address, `content` (the passages of the page that answer the query) and a relevance `score`. `search_depth` trades speed for relevance: `basic` (the default), `advanced` (the most relevant, slower, and twice the credits), `fast` or `ultra-fast`. `topic` is `general`, `news` or `finance`. `time_range` or `start_date` and `end_date` bound when a page was published. `include_answer` adds an answer written from the results, and `include_raw_content` each page's whole text. `include_domains` and `exclude_domains` bound the sites; `country` boosts a country's pages and `language` a language's.",
        notes: [
          "A search takes one Tavily credit, and two at `advanced` depth; an answer, the raw content and the number of results do not change it.",
        ],
      },
      examples: [
        {
          input: { body: { query: "who won the most recent Tour de France" } },
        },
        {
          input: {
            body: {
              query: "solid-state battery breakthroughs",
              topic: "news",
              time_range: "week",
              max_results: 5,
              include_answer: true,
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
          body: { query: asked.query, max_results: asked.limit },
        }),
        output: ({ response }) => ({
          results: pagesOf(at(response.body, "results"), {
            url: "url",
            title: "title",
            snippet: ["content"],
          }),
        }),
      },
      noResult: MISS,
      output: {
        type: "object",
        properties: {
          results: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                url: { type: "string" },
                content: { type: "string" },
                score: { type: "number" },
              },
              required: ["url"],
            },
          },
          answer: { type: ["string", "null"] },
        },
        required: ["results"],
      },
      usage: SEARCH_USAGE,
      request: { method: "POST", path: "/search" },
    },
    {
      name: "extract",
      meta: {
        summary: "The content of web pages, from their addresses.",
        description:
          "Reads up to twenty pages and returns each page's `raw_content` as markdown (or plain `text`). `query` reranks the content by relevance to it and `chunks_per_source` bounds how many passages come back for each page. `extract_depth` is `basic` or `advanced` (tables and embedded content, with more success and more credits). A page that could not be read is in `failed_results` with its error, and the rest still come back, so check both.",
        notes: [
          "Tavily takes a credit for every five pages it reads, and two at `advanced` depth.",
        ],
      },
      examples: [
        { input: { body: { urls: ["https://example.com"] } } },
        {
          input: {
            body: {
              urls: ["https://docs.tavily.com", "https://example.com"],
              extract_depth: "advanced",
              format: "text",
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: EXTRACT_PROPERTIES,
          required: ["urls"],
        },
      }),
      capability: {
        name: "web.page.read",
        input: (asked) => ({ body: { urls: [asked.url] } }),
        output: ({ response }) => ({
          content: at(response.body, "results", 0, "raw_content"),
        }),
      },
      // Every page failing is a 200 too, with nothing in `results`.
      noResult: MISS,
      output: {
        type: "object",
        properties: {
          results: PAGES,
          failed_results: {
            type: "array",
            items: {
              type: "object",
              properties: {
                url: { type: "string" },
                error: { type: "string" },
              },
              required: ["url"],
            },
          },
        },
        required: ["results"],
      },
      usage: EXTRACT_USAGE,
      request: { method: "POST", path: "/extract" },
    },
    {
      name: "map",
      meta: {
        summary: "The pages of a website, found by following its links.",
        description:
          "Walks a website from `url` as a graph and returns the addresses it finds, without their content. `max_depth` is how far from the page, `max_breadth` how many links to follow on each page, and `limit` the total. `select_paths`, `select_domains`, `exclude_paths` and `exclude_domains` are regular expressions that keep the walk where it should be, and `instructions` tells it in words what to look for. `allow_external` keeps links to other sites in the answer.",
        notes: [
          "The walk is done within the request, up to 150 seconds. Tavily takes a credit for every ten pages it finds, and two with `instructions`.",
        ],
      },
      examples: [
        { input: { body: { url: "https://docs.tavily.com" } } },
        {
          input: {
            body: {
              url: "https://docs.tavily.com",
              max_depth: 2,
              select_paths: ["/documentation/.*"],
              allow_external: false,
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        body: { type: "object", properties: CRAWL, required: ["url"] },
      }),
      noResult: MISS,
      output: {
        type: "object",
        properties: {
          base_url: { type: "string" },
          results: { type: "array", items: { type: "string" } },
        },
        required: ["results"],
      },
      capability: {
        name: "web.site.urls",
        input: (asked) => ({
          body: { url: asked.url, limit: asked.limit ?? 100 },
        }),
        output: ({ response }) => ({
          urls: entries(at(response.body, "results"), pageOf),
        }),
      },
      usage: MAP_USAGE,
      request: { method: "POST", path: "/map" },
    },
    {
      name: "crawl",
      meta: {
        summary:
          "The content of the pages of a website, found by following its links.",
        description:
          "Walks a website from `url` as a graph, as `map` does, and returns each page it reaches with its content as markdown (or plain `text`). It takes the walk's parameters of `map` and the extraction's of `extract`: `extract_depth`, `format` and `chunks_per_source`.",
        notes: [
          "The crawl is done within the request, up to 150 seconds. Tavily takes what a map takes for the walk and what an extraction takes for the pages it reads.",
        ],
      },
      examples: [
        { input: { body: { url: "https://docs.tavily.com", limit: 5 } } },
        {
          input: {
            body: {
              url: "https://docs.tavily.com",
              max_depth: 2,
              limit: 10,
              select_paths: ["/documentation/.*"],
              format: "text",
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            ...CRAWL,
            chunks_per_source: { type: "integer", minimum: 1, maximum: 5 },
            extract_depth: { enum: ["basic", "advanced"] },
            format: { enum: ["markdown", "text"] },
          },
          required: ["url"],
        },
      }),
      noResult: MISS,
      output: {
        type: "object",
        properties: { base_url: { type: "string" }, results: PAGES },
        required: ["results"],
      },
      usage: CRAWL_USAGE,
      request: { method: "POST", path: "/crawl" },
    },
  ],
};
