import {
  type Answered,
  at,
  Declined,
  filled,
  type Input,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf } from "../input";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  emptyAt,
  entries,
  isoOf,
  pagesOf,
  type Serves,
  serving,
  textOf,
  wholeOf,
} from "../serve";
import broadSearchFixture from "./fixtures/broad-search.json" with {
  type: "json",
};
import newsSearchFixture from "./fixtures/news-search.json" with {
  type: "json",
};
import searchFixture from "./fixtures/search.json" with { type: "json" };
import { generated } from "./generated";
import { logo } from "./logo";

// Octen is a web search API for agents, on its own index: ranked web results with highlights and
// full text, news, business and place search, image and video search, a broad search that splits a
// question into sub-queries and searches them in parallel, an extraction of pages, embeddings of
// text and images, and an answer written from what the search found.
//
// `search`, `news-search`, `broad-search`, and `pulse-search` work on the $5 free starting balance
// without a payment method on file and report exact counts in `meta.usage` (`num_search_queries`,
// `full_content_extra_count`, and for Pulse `billed_mode`). Other endpoints (`extract`,
// `image-search`, `business-search`, `place-search`, `answer`, `embedding`, `vl-embedding`,
// `video-search`, and async research/agent/generation) require a payment method or beta access
// (HTTP 403) and are not metered or sold yet.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); 402 (empty balance) and 403 (payment method or
// feature access required) are the provider's rejection; and 429 is the rate limit.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 || response.status === 403
    ? "provider_rejected"
    : undefined;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const wholeOr = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : fallback;

const metaQueries = ({ response }: Answered): number | null => {
  const value = at(response.body, "meta", "usage", "num_search_queries");
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

const metaFullContent = ({ response }: Answered): number | null => {
  const value = at(response.body, "meta", "usage", "full_content_extra_count");
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/** Worst-case billable full-content results beyond the `freePerQuery` included allowance. */
function fullContentBound(
  options: Readonly<Record<string, unknown>>,
  freePerQuery: number,
): number {
  const fc = options.full_content;
  if (!isRecord(fc) || fc.enable !== true) return 0;
  const count = wholeOr(options.count, 5);
  return Math.max(0, count - freePerQuery);
}

const SEARCH_USAGE: UsageDefinition = {
  meters: {
    queries: { estimate: () => 1, count: metaQueries },
    full_content: {
      estimate: (input) => fullContentBound(bodyOf(input), 10),
      count: metaFullContent,
    },
  },
};

const BROAD_SEARCH_USAGE: UsageDefinition = {
  meters: {
    queries: {
      estimate: (input) => wholeOr(bodyOf(input).max_queries, 5),
      count: metaQueries,
    },
    full_content: {
      estimate: (input) => {
        const body = bodyOf(input);
        const maxQueries = wholeOr(body.max_queries, 5);
        const options = isRecord(body.search_options)
          ? body.search_options
          : {};
        return maxQueries * fullContentBound(options, 10);
      },
      count: metaFullContent,
    },
  },
};

// Pulse Search bills in units of $0.0001 (100 micro-USD): 1 unit for `lite`, 2 units for
// `standard`, and 5 units ($0.0005) per extra full-content result beyond the 1 free result. Using
// a single unit meter ensures the bound holds even when a `standard` request falls back to `lite`.
const PULSE_SEARCH_USAGE: UsageDefinition = {
  meters: {
    units: {
      estimate: (input: Input) => {
        const body = bodyOf(input);
        if (body.mode !== "standard") return 1;
        return 2 + 5 * fullContentBound(body, 1);
      },
      count: ({ response }: Answered) => {
        const queries = metaQueries({ response } as Answered);
        if (queries === null) return null;
        const mode = at(response.body, "meta", "usage", "billed_mode");
        const perQuery = mode === "standard" ? 2 : 1;
        const extra = metaFullContent({ response } as Answered) ?? 0;
        return queries * perQuery + extra * 5;
      },
    },
  },
};

const METERED_USAGE: Readonly<Record<string, UsageDefinition>> = {
  search: SEARCH_USAGE,
  "news-search": SEARCH_USAGE,
  "broad-search": BROAD_SEARCH_USAGE,
  "pulse-search": PULSE_SEARCH_USAGE,
};

function metered(operation: OperationDefinition): OperationDefinition {
  const usage = METERED_USAGE[operation.name];
  return usage === undefined ? operation : { ...operation, usage };
}

// What a search and a page read are to a capability.
const SERVES: Record<string, Serves> = {
  search: {
    capability: {
      name: "web.search",
      input: (asked) => ({ body: { query: asked.query, count: asked.limit } }),
      output: ({ response }) => ({
        results: pagesOf(at(response.body, "data", "results"), {
          url: "url",
          title: "title",
          snippet: ["highlight"],
        }),
      }),
    },
    noResult: emptyAt("data", "results"),
  },
  "image-search": {
    capability: {
      name: "images.search",
      // It gives at most ten images, so a question for more is one it does not answer.
      input: (asked) =>
        typeof asked.limit === "number" && asked.limit > 10
          ? new Declined("gives at most 10 images", "limit")
          : {
              body: {
                inputs: [{ type: "text", data: asked.query }],
                count: asked.limit,
              },
            },
      output: ({ response }) => ({
        results: entries(
          at(response.body, "data", "results"),
          (item) => ({
            image_url: textOf(at(item, "url")),
            page_url: textOf(at(item, "source_page")),
            title: textOf(at(item, "title")),
            width: wholeOf(at(item, "width")),
            height: wholeOf(at(item, "height")),
            thumbnail_url: textOf(at(item, "thumbnail")),
          }),
          ["image_url"],
        ),
      }),
    },
    noResult: emptyAt("data", "results"),
  },
  "news-search": {
    capability: {
      name: "news.search",
      input: (asked) => ({ body: { query: asked.query, count: asked.limit } }),
      output: ({ response }) => ({
        results: entries(
          at(response.body, "data", "results"),
          (item) => ({
            url: at(item, "url"),
            title: textOf(at(item, "title")),
            published_at: isoOf(at(item, "time_published")),
            snippet: textOf(at(item, "highlight")),
          }),
          ["url", "title"],
        ),
      }),
    },
    noResult: emptyAt("data", "results"),
  },
  extract: {
    capability: {
      name: "web.page.read",
      input: (asked) => ({ body: { urls: [asked.url], format: "markdown" } }),
      output: ({ response }) => ({
        content: at(response.body, "data", "results", 0, "full_content"),
      }),
    },
    // Nothing was extracted, or the first page was not.
    noResult: {
      when: ({ response }) =>
        response.status === 200 &&
        (!filled(at(response.body, "data", "results")) ||
          at(response.body, "data", "results", 0, "status") !== "success"),
    },
  },
};

export const octen: ProviderDefinition = {
  name: "octen",
  meta: {
    title: "Octen",
    topics: ["web"],
    kind: "data",
    logo,
    summary:
      "Web search for agents on its own index: web, news, place, image and video search, page extraction, embeddings and answers.",
    homepage: "https://octen.ai",
    documentation: "https://docs.octen.ai",
    ask: [
      {
        say: "Search the web for the newest research on solid-state batteries and give me the highlights.",
        operation: "search",
        sample: sampleOf(searchFixture),
        reply:
          "## Solid-state battery research highlights (2026)\n\n| # | Title | Source | Published |\n|---|---|---|---|\n| 1 | **Research on solid-state lithium batteries: current industrialization status and stage-specific challenges** | link.springer.com | 2026-07-24 |\n| 2 | **Challenges and opportunities of solid-state aluminum ion batteries: from basic scientific research to application** | sciencedirect.com | 2026-02-09 |\n| 3 | **China eyes 2026 for mass producing world-first solid-state batteries** | interestingengineering.com | 2026-04-15 |\n\n- Academic reviews focus on scaling solid-state lithium and aluminum-ion architectures from lab to manufacturing.\n- Industry coverage highlights GAC-backed Greater Bay Technology rolling out its first A-sample.\n\nWant me to re-run with `full_content: { enable: true }` to inspect the full text of these articles?",
      },
      {
        say: "What is the latest news on artificial intelligence chips?",
        operation: "news-search",
        sample: sampleOf(newsSearchFixture),
        reply:
          "## Latest AI chips news\n\n| # | Headline | Outlet | Published (UTC) |\n|---|---|---|---|\n| 1 | **Nvidia stops shipping AI chips to China as pressure mounts over US export controls** (Short) | The Indian Express | 2026-11-19 09:37 |\n| 2 | **Nvidia stops shipping AI chips to China as pressure mounts over US export controls** | The Indian Express | 2026-11-19 09:36 |\n| 3 | **Remember the frontier AI pause? Chip companies don’t either** | The Verge | 2026-11-18 15:44 |\n\nCoverage centers on US export control pressure on Nvidia shipments to China and fall 2026 Nvidia/AMD earnings momentum.\n\nWant me to narrow the news search to a specific outlet or date range?",
      },
      {
        say: "Run a broad search on major AI chip makers across multiple sub-queries.",
        operation: "broad-search",
        sample: sampleOf(broadSearchFixture),
        reply:
          "## Broad search: major AI chip makers\n\nOcten decomposed the question into **2 parallel sub-queries**: `major AI chip makers` and `major AI chip makers 2026`:\n\n| Sub-query | Top sources returned |\n|---|---|\n| **major AI chip makers** | **WSJ** (*Chip Makers Will Bear Brunt if AI Buildout Slows Down*), **IBM** (*The great AI chip rush*, *Custom chips drive AI’s future*) |\n| **major AI chip makers 2026** | **Reuters** (*AI boom draws chip supply from other end-markets*), **CryptoBriefing** (*Nvidia still owns the AI chip race, but AMD and Intel are making Wall Street reconsider*), **The Motley Fool** |\n\nThemes across both sub-queries cover Nvidia's lead, rising competition from AMD, Intel, and custom ASICs, and upstream wafer supply pressure.\n\nWant me to expand `max_queries` or pull full content for the IBM and Reuters pieces?",
      },
    ],
    limits: [
      "Octen takes the cost of each call from the team's own balance, by what a call uses; a new account has a small free balance.",
      "A key has a rate in queries a second by its plan: 10 on Free, 20 once credits are added; Octen answers 429 beyond it.",
      "Deep research, the search agent and the generations run after the call returns and are read by their own operations, and they cost the most.",
      "It does not reach the relay of calls to language models, nor the download of a generated video.",
    ],
    keySource: {
      url: "https://octen.ai/platform/api-keys",
      steps: [
        "Sign in to the Octen platform and open API keys.",
        "Create a key and copy it.",
        "A payment method, or a balance, is needed for the paid operations.",
      ],
    },
  },
  hosts: ["https://api.octen.ai"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: serving(operationsOf(generated), SERVES).map(metered),
};
