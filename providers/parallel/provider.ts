import {
  type Answered,
  at,
  filled,
  type Input,
  type Json,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import {
  emptyAt,
  entries,
  pagesOf,
  type Serves,
  serving,
  textOf,
  wholeOf,
} from "../serve";
import searchEntitiesFixture from "./fixtures/search-entities.json" with {
  type: "json",
};
import searchPlacesFixture from "./fixtures/search-places.json" with {
  type: "json",
};
import searchWebFixture from "./fixtures/search-web-fast.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";

// Parallel is a web research API for agents: web search with excerpts, URL extraction into
// markdown, image and place search, grounded decisions, fast entity search, and asynchronous
// research tasks, FindAll runs, and web monitors.
//
// Six synchronous, stateless read endpoints are metered and sold:
// - `search-web`: `units` ($0.001 each) — 1 unit for `turbo`/`fast` or 5 for `basic`/`advanced`
//   (default `advanced`), plus 1 unit per result beyond 10 from `sku_additional_search_results`.
// - `extract-pages`: `urls` ($0.001 each) — sum of `sku_extract*` counts in response `usage`.
// - `search-images` & `search-places`: `units` ($0.001 each) — 1 for `fast`, 5 for `advanced` (default).
// - `make-grounded-decision`: `requests` ($0.001 each) — 1 per 2xx response.
// - `search-entities`: `units` ($0.00005 each) — 100 units for the request (up to 100 results) plus
//   1 unit per returned entity beyond 100.
// Asynchronous Task/FindAll runs, ongoing Monitors, shared Memory, Chat Completions, and Responses
// (which can invoke unbounded pay-per-use data partners or streaming) are left unmetered (BYOK only).
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); 402 (no balance) and 403 (plan restriction) are
// `provider_rejected`; 429 is the rate limit.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 || response.status === 403
    ? "provider_rejected"
    : undefined;

const isOk = (status: number): boolean => status >= 200 && status < 300;

const skuCount = (body: Json | undefined, name: string): number | null => {
  const usage = at(body, "usage");
  if (!Array.isArray(usage)) return null;
  let total = 0;
  let found = false;
  for (const item of usage) {
    if (
      typeof item === "object" &&
      item !== null &&
      (item as { name?: unknown }).name === name &&
      typeof (item as { count?: unknown }).count === "number"
    ) {
      total += (item as { count: number }).count;
      found = true;
    }
  }
  return found ? total : null;
};

const extractSkuCount = (body: Json | undefined): number | null => {
  const usage = at(body, "usage");
  if (!Array.isArray(usage)) return null;
  let total = 0;
  let found = false;
  for (const item of usage) {
    if (
      typeof item === "object" &&
      item !== null &&
      typeof (item as { name?: unknown }).name === "string" &&
      (item as { name: string }).name.startsWith("sku_extract") &&
      typeof (item as { count?: unknown }).count === "number"
    ) {
      total += (item as { count: number }).count;
      found = true;
    }
  }
  return found ? total : null;
};

const webBaseUnits = (input: Input): number => {
  const mode = at(input.body, "mode");
  return mode === "turbo" || mode === "fast" ? 1 : 5;
};

const fastOrAdvancedUnits = (input: Input): number =>
  at(input.body, "mode") === "fast" ? 1 : 5;

const USAGE: Readonly<Record<string, UsageDefinition>> = {
  "search-web": {
    meters: {
      units: {
        estimate: (input) => {
          const maxResults = at(input.body, "advanced_settings", "max_results");
          const extra =
            typeof maxResults === "number" && maxResults > 10
              ? Math.floor(maxResults) - 10
              : 0;
          return webBaseUnits(input) + extra;
        },
        count: ({ input, response }: Answered) => {
          if (!isOk(response.status)) return 0;
          const baseCalls = skuCount(response.body, "sku_search") ?? 1;
          const extra =
            skuCount(response.body, "sku_additional_search_results") ?? 0;
          return baseCalls * webBaseUnits(input) + extra;
        },
      },
    },
  },
  "extract-pages": {
    meters: {
      urls: {
        estimate: (input) => {
          const urls = at(input.body, "urls");
          return Array.isArray(urls) ? Math.max(1, urls.length) : 1;
        },
        count: ({ response }: Answered) => {
          if (!isOk(response.status)) return 0;
          const reported = extractSkuCount(response.body);
          if (reported !== null) return reported;
          const results = at(response.body, "results");
          return Array.isArray(results) ? results.length : 0;
        },
      },
    },
  },
  "search-images": {
    meters: {
      units: {
        estimate: fastOrAdvancedUnits,
        count: ({ input, response }: Answered) => {
          if (!isOk(response.status)) return 0;
          const baseCalls = skuCount(response.body, "sku_search") ?? 1;
          return baseCalls * fastOrAdvancedUnits(input);
        },
      },
    },
  },
  "search-places": {
    meters: {
      units: {
        estimate: fastOrAdvancedUnits,
        count: ({ input, response }: Answered) => {
          if (!isOk(response.status)) return 0;
          const baseCalls = skuCount(response.body, "sku_search") ?? 1;
          return baseCalls * fastOrAdvancedUnits(input);
        },
      },
    },
  },
  "make-grounded-decision": {
    meters: {
      requests: {
        estimate: () => 1,
        count: ({ response }: Answered) => (isOk(response.status) ? 1 : 0),
      },
    },
  },
  "search-entities": {
    meters: {
      units: {
        estimate: (input) => {
          const limit = at(input.body, "match_limit");
          const extra =
            typeof limit === "number" && limit > 100
              ? Math.floor(limit) - 100
              : 0;
          return 100 + extra;
        },
        count: ({ response }: Answered) => {
          if (!isOk(response.status)) return 0;
          const entities = at(response.body, "entities");
          const count = Array.isArray(entities) ? entities.length : 0;
          return 100 + Math.max(0, count - 100);
        },
      },
    },
  },
};

function metered(operation: OperationDefinition): OperationDefinition {
  const usage = USAGE[operation.name];
  if (usage === undefined) return operation;
  // A decision is billed once per request, regardless of the context or question keys.
  return operation.name === "make-grounded-decision"
    ? { ...operation, usage, costIndependentBodyFields: ["state", "questions"] }
    : { ...operation, usage };
}

// What a search and a page read are to a capability. Parallel puts the question in `objective` and
// keywords in `search_queries`; the capability's query is both.
const SERVES: Record<string, Serves> = {
  "search-web": {
    capability: {
      name: "web.search",
      input: (asked) => ({
        body: {
          objective: asked.query,
          search_queries: [asked.query],
          advanced_settings:
            asked.limit === undefined
              ? undefined
              : { max_results: asked.limit },
        },
      }),
      output: ({ response }) => ({
        results: pagesOf(
          at(response.body, "results"),
          // The passages of the page that answer the objective, the most relevant first.
          { url: "url", title: "title", snippet: ["excerpts"] },
        ),
      }),
    },
    noResult: emptyAt("results"),
  },
  "search-images": {
    capability: {
      name: "images.search",
      input: (asked) => ({
        body: {
          search_queries: [asked.query],
          advanced_settings:
            asked.limit === undefined
              ? undefined
              : { max_results: asked.limit },
        },
      }),
      output: ({ response }) => ({
        results: entries(
          at(response.body, "results"),
          (item) => ({
            image_url: textOf(at(item, "image_url")),
            page_url: textOf(at(item, "source_page_url")),
            title: textOf(at(item, "title")),
            width: wholeOf(at(item, "width")),
            height: wholeOf(at(item, "height")),
          }),
          ["image_url"],
        ),
      }),
    },
    noResult: emptyAt("results"),
  },
  "extract-pages": {
    capability: {
      name: "web.page.read",
      input: (asked) => ({
        body: {
          urls: [asked.url],
          advanced_settings: { full_content: true },
        },
      }),
      output: ({ response }) => ({
        content: at(response.body, "results", 0, "full_content"),
      }),
    },
    // Nothing was extracted, or the text that was asked for is not there.
    noResult: {
      when: ({ input, response }) =>
        response.status === 200 &&
        (!filled(at(response.body, "results")) ||
          (at(input.body, "advanced_settings", "full_content") === true &&
            !filled(at(response.body, "results", 0, "full_content")))),
    },
  },
};

export const parallel: ProviderDefinition = {
  name: "parallel",
  meta: {
    title: "Parallel",
    topics: ["web"],
    kind: "data",
    logo,
    summary:
      "Web research for agents: search, page extraction, grounded answers, deep research tasks, entity lists and web monitors.",
    homepage: "https://parallel.ai",
    documentation: "https://docs.parallel.ai",
    ask: [
      {
        say: "Search the web for the latest news on solid-state batteries and give me excerpts with sources.",
        operation: "search-web",
        sample: sampleOf(searchWebFixture),
        reply:
          "## Solid-state battery developments (2026)\n\n| Source | Title | Key excerpt |\n|---|---|---|\n| **IATA** (`iata.org`) | Battery guidance document | 2026 dangerous-goods guidance covering Class 9 lithium and sodium-ion classifications (UN 3090) |\n| **ZeroCarbonDrive** (`zerocarbondrive.com`) | Solid-State Batteries in Electric Aviation: 2026 Outlook | Highlights doubled energy density and elimination of thermal runaway for zero-emission aircraft |\n| **NewMarketPitch** (`newmarketpitch.com`) | Solid-State Battery Market Report 2026 | Notes solid-state developers including Factorial now facing public-market investors and commercial rules |\n\nWant me to extract the full text of the electric aviation outlook or run an `advanced` search for OEM production timelines?",
      },
      {
        say: "Find specialty coffee shops in Shibuya, Tokyo that are open now.",
        operation: "search-places",
        sample: sampleOf(searchPlacesFixture),
        reply:
          "## Coffee shops in Shibuya, Tokyo\n\n| Place | Address | Distance | Hours | Status |\n|---|---|---|---|---|\n| **Sedai Coffee and Roasters** | 1F, 5-29-9 Jingumae, Shibuya | 0.49 km | Mon–Fri 09:00–19:00, Sat–Sun 10:00–18:00 | Open now · Excellent |\n| **Torahebi Coffee** | Shibuya PARCO 3F, 15-1 Udagawacho | 0.24 km | Daily 11:00–21:00 | Open now · Excellent |\n| **AIR DRIP COFFEE SHIBUYA** | 1-27-1 Shoto, Shibuya | 0.58 km | Daily 10:00–19:00 | Open now · Excellent |\n\n**Torahebi Coffee** at Shibuya PARCO is closest (0.24 km) and stays open latest (21:00).\n\nWant me to expand the radius or search another Tokyo neighborhood?",
      },
      {
        say: "Find AI infrastructure startups based in San Francisco.",
        operation: "search-entities",
        sample: sampleOf(searchEntitiesFixture),
        reply:
          "## AI infrastructure startups in San Francisco\n\n| Company | Website | Focus | Stage |\n|---|---|---|---|\n| **SkyAIApp** | skyaiapp.com | AI application infrastructure for multi-model routing, runtime, and governance | Unfunded |\n| **DAIFoundry** | daifoundry.com | Open-source tools, ethical datasets, and edge AI inference frameworks (founded 2025) | Unfunded |\n| **ai-infra.ai** | ai-infra.ai | Real-time data feeds that normalize and validate streams for enterprise AI | Unfunded |\n\nWant me to raise `match_limit` to pull up to 100 matching companies or narrow the objective by funding stage?",
      },
    ],
    limits: [
      "Parallel bills the team's own account for each call: a search is about a tenth to half a cent, a task from half a cent to over two dollars, and a monitor each time it checks.",
      "A task, a FindAll run or a monitor runs after the call returns, for seconds to hours, and is read by its own operations; a monitor keeps running and billing until it is cancelled.",
      "It does not reach the streams of events, which stay open, so progress is read by polling.",
      "A key has a rate by product, such as 600 searches a minute and 300 FindAll runs an hour, and Parallel answers 429 beyond it.",
    ],
    keySource: {
      url: "https://platform.parallel.ai",
      steps: [
        "Sign in to the Parallel platform and open the API keys page.",
        "Create a key and copy it.",
      ],
    },
  },
  hosts: ["https://api.parallel.ai"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "x-api-key", value: "{key}" }],
  },
  failure,
  operations: serving(operationsOf(generated), SERVES).map(metered),
};
