import {
  type Answered,
  at,
  filled,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  emptyAt,
  numberedPages,
  paged,
  pagesOf,
  type Serves,
  serving,
} from "../serve";
import fetchUrlsFixture from "./fixtures/fetch-urls.json" with { type: "json" };
import searchNewsFixture from "./fixtures/search-news.json" with {
  type: "json",
};
import searchWebFixture from "./fixtures/search-web.json" with { type: "json" };
import { generated } from "./generated";
import { logo } from "./logo";

// TinyFish runs a web agent plus fast, stateless search (TinySearch) and multi-URL extraction
// (TinyFetch). The two stateless read endpoints are metered and sold:
// - `search-web` (`GET api.search.tinyfish.ai/`): metered in `queries` (1 per 2xx response).
// - `fetch-urls` (`POST api.fetch.tinyfish.ai/`): metered in `urls` (number of successfully
//   extracted entries in `results[]`, bounded by `urls.length`).
// Browser automations, async research runs, monitors, datasets, browser profiles, wallet, and
// usage endpoints remain unmetered (BYOK only).
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default), 402 is `provider_rejected`, and 429 is the rate
// limit.

const AGENT = "https://agent.tinyfish.ai";
const FETCH = "https://api.fetch.tinyfish.ai";
const SEARCH = "https://api.search.tinyfish.ai";

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 ? "provider_rejected" : undefined;

const isOk = (status: number): boolean => status >= 200 && status < 300;

const USAGE: Readonly<Record<string, UsageDefinition>> = {
  "search-web": {
    meters: {
      queries: {
        estimate: () => 1,
        count: ({ response }: Answered) => (isOk(response.status) ? 1 : 0),
      },
    },
  },
  "fetch-urls": {
    meters: {
      urls: {
        estimate: (input) => {
          const urls = at(input.body, "urls");
          return Array.isArray(urls) ? Math.max(1, urls.length) : 1;
        },
        count: ({ response }: Answered) => {
          if (!isOk(response.status)) return 0;
          const results = at(response.body, "results");
          return Array.isArray(results) ? results.length : 0;
        },
      },
    },
  },
};

function metered(operation: OperationDefinition): OperationDefinition {
  const usage = USAGE[operation.name];
  return usage === undefined ? operation : { ...operation, usage };
}

/** The operation sent to the host that serves it, with its own path. */
function hosted(operation: OperationDefinition): OperationDefinition {
  for (const [prefix, baseUrl] of [
    ["/fetch", FETCH],
    ["/search", SEARCH],
  ] as const) {
    const path = operation.request.path;
    if (path === prefix || path.startsWith(`${prefix}/`))
      return {
        ...operation,
        request: {
          ...operation.request,
          baseUrl,
          path: path.slice(prefix.length) || "/",
        },
      };
  }
  return operation;
}

// What a search and a page read are to a capability. A search takes no count, so the answer is cut
// to the limit.
const SERVES: Record<string, Serves> = {
  "search-web": {
    capability: {
      name: "web.search",
      input: (asked) => ({ query: { query: asked.query } }),
      output: ({ response }) => ({
        results: pagesOf(at(response.body, "results"), {
          url: "url",
          title: "title",
          snippet: ["snippet"],
        }),
      }),
    },
    noResult: emptyAt("results"),
  },
  "fetch-urls": {
    capability: {
      name: "web.page.read",
      input: (asked) => ({ body: { urls: [asked.url], format: "markdown" } }),
      output: ({ response }) => ({
        content: at(response.body, "results", 0, "text"),
      }),
    },
    // Nothing was fetched, or the one page asked for has no text.
    noResult: {
      when: ({ input, response }) =>
        response.status === 200 &&
        (!filled(at(response.body, "results")) ||
          (at(input.body, "urls", 1) === undefined &&
            !filled(at(response.body, "results", 0, "text")))),
    },
  },
};

// A search is ten results a page, counted from page 0, and goes on while a page has results.
const PAGING = {
  "search-web": numberedPages("page", { items: ["results"], first: 0 }),
};

export const tinyfish: ProviderDefinition = {
  name: "tinyfish",
  meta: {
    title: "TinyFish",
    topics: ["web"],
    kind: "data",
    logo,
    summary:
      "A web agent that does tasks in a real browser, plus web search, bulk page fetch, cited research, monitors and datasets.",
    homepage: "https://tinyfish.ai",
    documentation: "https://docs.tinyfish.ai",
    ask: [
      {
        say: "Search the web for solid-state battery breakthroughs and chemistry tradeoffs in 2026.",
        operation: "search-web",
        sample: sampleOf(searchWebFixture),
        reply:
          "## Top web results for “solid state batteries 2026”\n\n| # | Title | Site | Date | Highlight |\n|---|---|---|---|---|\n| 1 | **Solid-State Batteries: The 2026 Guide to Chemistry, Challenges, and Status** | xnergy.us | Jun 23, 2026 | Compares sulfide, halide, and oxide electrolyte tradeoffs and commercialization status |\n| 2 | **Range anxiety is dead: Massive solid-state battery breakthrough coming in 2026** | resetera.com | — | Community discussion of announced 2026 solid-state milestones |\n| 3 | **Lithium Solid-State Batteries in 2026: Promise, Physics, and the Path to Commercial Reality** | batterytechonline.com | Apr 14, 2026 | Examines solid-solid cathode/anode interface contact area, pressure, and mechanical compliance |\n\nWant me to fetch the full markdown text of the `xnergy.us` and `batterytechonline.com` articles in one `fetch-urls` call?",
      },
      {
        say: "Find the latest news articles covering EU AI Act compliance.",
        operation: "search-web",
        sample: sampleOf(searchNewsFixture),
        reply:
          "## Latest EU AI Act news (`domain_type: news`)\n\n| # | Headline | Publisher | Published |\n|---|---|---|---|\n| 1 | **Five Steps for Amended EU AI Act Compliance [Video]** | The National Law Review | 20 Nov 2026 |\n| 2 | **What the EU AI Act means for enterprise content** | Copyleaks | 19 Nov 2026 |\n| 3 | **Yes, the EU AI Act Covers Agentic AI—Here’s How** | Unite.AI | 19 Nov 2026 |\n\nWant me to extract the Unite.AI article on agentic AI rules or filter by a specific date range?",
      },
      {
        say: "Fetch https://example.com and give me its text as markdown.",
        operation: "fetch-urls",
        sample: sampleOf(fetchUrlsFixture),
        reply:
          "## Fetched page: Example Domain (`https://example.com`)\n\n- **Title**: Example Domain\n- **Language**: `en` · **Format**: `markdown` · **Latency**: 35 ms\n- **Extracted text**: *“This domain is for use in documentation examples without needing permission. This is not a service; avoid relying on it for testing and monitoring purposes.”*\n\nWant me to fetch up to 10 URLs in parallel or include outbound `links` and `page_metadata`?",
      },
    ],
    limits: [
      "TinyFish takes credits from the team's own account for what runs, and an automation, a research or a dataset population runs after the call returns for as long as it takes.",
      "An automation drives a real browser on the live web, and can submit forms and click through flows, and what it does there is not undone.",
      "It does not reach the streams of events, which stay open, so progress is read by polling; browser sessions, which are driven over a websocket; or the password vault.",
      "A monitor keeps running and spending credits until it is deleted.",
    ],
    keySource: {
      url: "https://agent.tinyfish.ai/api-keys",
      steps: [
        "Sign in to TinyFish and open the API Keys page.",
        "Create a key and copy it.",
      ],
    },
  },
  hosts: [AGENT, FETCH, SEARCH],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "X-API-Key", value: "{key}" }],
  },
  failure,
  operations: serving(operationsOf(generated), SERVES)
    .map(hosted)
    .map(metered)
    .map(paged(PAGING)),
};
