import {
  type Answered,
  at,
  type Input,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  emptyAt,
  entries,
  isoOf,
  pageOf,
  pagesOf,
  type Serves,
  serving,
  textOf,
} from "../serve";
import crawlFixture from "./fixtures/crawl.json" with { type: "json" };
import mapsFixture from "./fixtures/maps.json" with { type: "json" };
import searchFixture from "./fixtures/search.json" with { type: "json" };
import { generated } from "./generated";
import { logo } from "./logo";

// Search1API is web access for agents behind one key: a search across several engines (Google, Bing
// and others), news, trending topics on developer platforms, an agentic search that picks the
// engines a request needs, Google Maps places, the content of a page, a site's sitemap, a deep
// crawl, a screenshot, and extraction by a schema.
//
// Every billable response reports the exact credits charged in the `x-search1api-credits` response
// header (1 for search, news, crawl, sitemap, trending; 2 for screenshot; 3 for maps; 5 for ask;
// 10 for extract; plus 1 per crawled result when `crawl_results > 0`, summed across batch arrays).
// `usage` (account balance), `feedback` (write), and async `deepcrawl` / `deepcrawl-status` are
// not metered or sold.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); 402 is an account with no credits left, which is
// not the connection's to mend, so it is the provider's rejection; and 429 is the rate limit.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 ? "provider_rejected" : undefined;

/** What Search1API says a call charged, from the `x-search1api-credits` response header. */
const credits = ({ response }: Answered): number | null => {
  const said = response.headers["x-search1api-credits"];
  if (said === undefined) return null;
  const value = Number(said);
  return Number.isFinite(value) ? value : null;
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const searchItemBound = (item: unknown): number => {
  if (!isRecord(item)) return 1;
  const crawl =
    typeof item.crawl_results === "number" && item.crawl_results > 0
      ? Math.floor(item.crawl_results)
      : 0;
  return 1 + crawl;
};

const searchBound = (input: Input): number => {
  const { body } = input;
  if (Array.isArray(body)) {
    return body.reduce((sum, item) => sum + searchItemBound(item), 0);
  }
  return searchItemBound(body);
};

const crawlBound = (input: Input): number =>
  Array.isArray(input.body) ? Math.max(1, input.body.length) : 1;

const ESTIMATORS: Readonly<Record<string, (input: Input) => number>> = {
  search: searchBound,
  news: searchBound,
  crawl: crawlBound,
  sitemap: () => 1,
  trending: () => 1,
  screenshot: () => 2,
  maps: () => 3,
  ask: () => 5,
  extract: () => 10,
};

function metered(operation: OperationDefinition): OperationDefinition {
  const estimate = ESTIMATORS[operation.name];
  if (estimate === undefined) return operation;
  const usage: UsageDefinition = {
    meters: { credits: { estimate, count: credits } },
  };
  return { ...operation, usage };
}

// What a search and a page read are to a capability. A crawl of one address reads that page.
const SERVES: Record<string, Serves> = {
  search: {
    capability: {
      name: "web.search",
      input: (asked) => ({
        body: { query: asked.query, max_results: asked.limit },
      }),
      output: ({ response }) => ({
        results: pagesOf(at(response.body, "results"), {
          url: "link",
          title: "title",
          snippet: ["snippet"],
        }),
      }),
    },
    noResult: emptyAt("results"),
  },
  news: {
    capability: {
      name: "news.search",
      input: (asked) => ({
        body: { query: asked.query, max_results: asked.limit },
      }),
      output: ({ response }) => ({
        results: entries(
          at(response.body, "results"),
          (item) => ({
            url: at(item, "link"),
            title: textOf(at(item, "title")),
            published_at: isoOf(at(item, "published_date")),
            snippet: textOf(at(item, "snippet")),
          }),
          ["url", "title"],
        ),
      }),
    },
    noResult: emptyAt("results"),
  },
  sitemap: {
    capability: {
      name: "web.site.urls",
      input: (asked) => ({ body: { url: asked.url, type: "sitemap" } }),
      output: ({ response }) => ({
        urls: entries(at(response.body, "links"), pageOf),
      }),
    },
    noResult: emptyAt("links"),
  },
  crawl: {
    capability: {
      name: "web.page.read",
      input: (asked) => ({ body: { url: asked.url } }),
      output: ({ response }) => ({
        content: at(response.body, "results", "content"),
      }),
    },
    noResult: emptyAt("results", "content"),
  },
};

export const search1api: ProviderDefinition = {
  name: "search1api",
  meta: {
    title: "Search1API",
    topics: ["web"],
    kind: "data",
    logo,
    summary:
      "Web access for agents: multi-engine search, news, Maps places, page content, crawling, screenshots and extraction.",
    homepage: "https://s1.dev",
    documentation: "https://s1.dev/docs",
    ask: [
      {
        say: "Search the web for the latest developments on the EU AI Act.",
        operation: "search",
        sample: sampleOf(searchFixture),
        reply:
          "## Top results for “EU AI Act 2026”\n\n| # | Page | Site | Summary |\n|---|---|---|---|\n| 1 | **EU Artificial Intelligence Act** | artificialintelligenceact.eu | Tracks up-to-date developments on Europe's comprehensive AI regulation |\n| 2 | **AI Act · Shaping Europe's digital future** | digital-strategy.ec.europa.eu | Official European Commission page for Regulation (EU) 2024/1689 |\n| 3 | **High-level summary of the AI Act** | artificialintelligenceact.eu | Notes prohibitions applicable since 2 February 2025 and compliance milestones |\n\nWant me to crawl the high-level summary page or search `news` for the latest enforcement updates?",
      },
      {
        say: "Read https://example.com and give me its text.",
        operation: "crawl",
        sample: sampleOf(crawlFixture),
        reply:
          "## Crawled page: Example Domain (`https://example.com/`)\n\nSearch1API returned the page body cleanly with navigation stripped:\n\n- **Title**: Example Domain\n- **Content**: *“This domain is for use in documentation examples without needing permission. This is not a service; avoid relying on it for testing and monitoring purposes.”*\n\nWant me to crawl another URL or send a batch array of URLs in one request?",
      },
      {
        say: "Find coffee shops near Shibuya with their ratings and phone numbers.",
        operation: "maps",
        sample: sampleOf(mapsFixture),
        reply:
          "## Coffee shops near Shibuya\n\n| Place | Address | Rating | Hours | Phone |\n|---|---|---|---|---|\n| **Blue Bottle Coffee - Shibuya Cafe** | 1-7-3 Jinnan, Shibuya | **4.6** (1,747 reviews) | 8 AM–8 PM | Not listed |\n| **WOODBERRY COFFEE SHIBUYA** | 2-20-18 Higashi, Shibuya | **4.4** (793 reviews) | 8:30 AM–7 PM | +81 3-5962-7518 |\n| **Double Tall Coffee Bar** | 1-23-16 Shibuya | **4.8** (318 reviews) | 9 AM–7 PM | +81 3-3409-8869 |\n\n**Double Tall Coffee Bar** has the highest rating (4.8), while **Blue Bottle Coffee - Shibuya Cafe** has the largest review count (1,747).\n\nWant me to pull the next page of Shibuya coffee shops or search another Tokyo neighborhood?",
      },
    ],
    limits: [
      "Search1API takes credits from the team's own account for each call, one for most and five for an agentic `ask`; `usage` says what has been used.",
      "A deep crawl runs after the call returns and is read by `deepcrawl-status`, and it spends credits for every page it reaches.",
      "A key has a rate by its plan, and Search1API answers 429 beyond it.",
      "A screenshot and a crawl read pages as they are on the web, and a site's own terms apply.",
    ],
    keySource: {
      url: "https://app.s1.dev",
      steps: [
        "Sign in to Search1API and open the dashboard.",
        "Create an API key and copy it.",
      ],
    },
  },
  hosts: ["https://api.search1api.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: serving(operationsOf(generated), SERVES).map(metered),
};
