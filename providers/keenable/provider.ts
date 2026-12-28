import {
  type Answered,
  at,
  type CostDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { emptyAt, pagesOf } from "../serve";
import fetchFixture from "./fixtures/fetch.json" with { type: "json" };
import searchFixture from "./fixtures/search.json" with { type: "json" };
import { logo } from "./logo";

// Keenable is web search and page fetch for agents, on its own index: a search returns ranked pages
// with the part of each that answers the query, and a fetch returns a page as markdown, or only
// the part that a prompt asks for. Every authenticated search and fetch response reports what it
// took in `usage.credits` (1 credit across `search.pro`, `search.realtime`, `fetch`, and
// `fetch.live`), which is stripped from the answer given to the caller so account balance fields
// (`credits_remaining`, `paid`) never leave the deployment. `feedback` is a write and is not
// metered or sold.
//
// Keenable also answers without a key at `/v1/search/public` and `/v1/fetch/public`, which are
// limited per IP address, and a deployment's requests leave from addresses that it shares, so these
// operations take a key instead of relying on that.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); 402 is an account with no credits, which is not
// the connection's to mend, so it is the provider's rejection; and 429 is the rate limit.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 ? "provider_rejected" : undefined;

/** What Keenable says a call took, in credits. */
const credits = ({ response }: Answered): number | null => {
  const said = at(response.body, "usage", "credits");
  return typeof said === "number" ? said : null;
};

/** Where Keenable reports what a call cost; removing `usage` also hides `credits_remaining`. */
const COST: CostDefinition = {
  amount: credits,
  unit: "credits",
  fields: ["usage"],
};

const METERED: UsageDefinition = {
  meters: { credits: { estimate: () => 1, count: credits } },
};

const DATE =
  "A date, a timestamp or a relative delta such as `7d` back from now.";

export const keenable: ProviderDefinition = {
  name: "keenable",
  meta: {
    title: "Keenable",
    topics: ["web"],
    kind: "data",
    logo,
    summary:
      "Web search and page fetch for agents on Keenable's own index, with citable results and markdown pages.",
    homepage: "https://keenable.ai",
    documentation: "https://docs.keenable.ai",
    ask: [
      {
        say: "Search arXiv for papers on post-training quantization from this year.",
        operation: "search",
        sample: sampleOf(searchFixture),
        reply:
          "## Recent arXiv papers on post-training quantization\n\n| # | Paper | Source | Focus |\n|---|---|---|---|\n| 1 | **Beyond 4 bits: Data-Centric Post-training Quantization and Recovery** | arxiv.org/pdf/2610.28537 | Compares 4-bit weight-only baselines (AWQ, SmoothQuant, QuaRot, SpinQuant) and recovery methods |\n| 2 | **TileQuant: Tile as the Precision-Allocation Unit for LLM Mixed-Precision Post-Training Quantization** | arxiv.org/pdf/2611.07217 | Allocates mixed precision at tile granularity for LLM post-training quantization |\n| 3 | **A Unified Hessian-Guided Framework for Post-Training Quantization** | arxiv.org/pdf/2610.40345v1.pdf | Uses a tractable Fisher approximation to jointly optimize ranges, linear transforms, and weight rounding |\n\nAll three results came back in `pro` mode from `arxiv.org`, indexed in November 2026.\n\nWant me to fetch one of these papers and summarize its methodology and benchmark results?",
      },
      {
        say: "Read https://example.com and tell me what it says.",
        operation: "fetch",
        sample: sampleOf(fetchFixture),
        reply:
          "## Example Domain (`https://example.com/`)\n\nKeenable returned the full page as clean markdown (**156 characters**, not truncated):\n\n- **Purpose**: Reserved for use in documentation examples without needing permission\n- **Restriction**: Not a live service; avoid relying on it for testing or monitoring purposes\n\nWant me to fetch another URL, or pass a `prompt` to extract specific fields from a longer page?",
      },
    ],
    limits: [
      "Keenable takes credits from the team's own account, and gives 100,000 requests a month with a key; it answers 402 once they are spent.",
      "A search returns at most 50 results, and `mode` is `pro` (deeper) or `realtime` (fastest), each billed as its own kind of call.",
      "A page that is not in Keenable's index is fetched when it is asked for, and `live` fetches the current version of one that is.",
      "A page is cut to `max_chars` (50,000 by default), and `truncated` says so.",
    ],
    keySource: {
      url: "https://app.keenable.ai/console",
      steps: [
        "Sign in to the Keenable console.",
        "Create a key; it begins with keen_.",
        "Copy the key. It lifts the hourly limit that calls without a key have.",
      ],
    },
  },
  hosts: ["https://api.keenable.ai"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "X-API-Key", value: "{key}" }],
  },
  failure,
  operations: [
    {
      name: "search",
      meta: {
        summary: "Ranked web pages for a query, with the text that answers it.",
        description:
          "Searches Keenable's index, which is semantic, so `query` is best written as a description of the page wanted. It also takes `site:` and `-site:` operators, a quoted phrase and a leading `-` for a word to leave out. Each result has a `title`, `url`, a `snippet` of the page's text chosen for the query, and when known `published_at` and `acquired_at` (when Keenable indexed it). `site` narrows to one site and its subdomains, `exclude_domains` leaves hosts out, `published_after` and `published_before` bound when a page was published, `acquired_after` and `acquired_before` when it was indexed, and `query_time` searches the index as it stood then. `max_results` is 1 to 50, and `snippet_max_length` caps each snippet. A result whose address starts `https://cards.keenable.ai/w/` is a card that Keenable wrote for a price or a fact, and works for a day; `disable_cards` leaves them out.",
        notes: [
          "Keenable takes credits from the team's own account, by `mode`.",
        ],
      },
      examples: [
        { input: { body: { query: "post-training quantization LLM" } } },
        {
          input: {
            body: {
              query: "post-training quantization LLM",
              site: "arxiv.org",
              published_after: "2026-01-01",
              max_results: 5,
              snippet_max_length: 300,
            },
          },
        },
      ],
      effect: "read",
      usage: METERED,
      cost: COST,
      input: parameters({
        body: {
          type: "object",
          properties: {
            query: { type: "string", minLength: 1 },
            mode: { enum: ["pro", "realtime"] },
            site: { type: "string", minLength: 1 },
            exclude_domains: {
              type: "array",
              items: { type: "string", minLength: 1 },
              maxItems: 1000,
            },
            published_after: { type: "string", description: DATE },
            published_before: { type: "string", description: DATE },
            acquired_after: { type: "string", description: DATE },
            acquired_before: { type: "string", description: DATE },
            query_time: { type: "string", description: DATE },
            max_results: { type: "integer", minimum: 1, maximum: 50 },
            snippet_max_length: {
              type: "integer",
              minimum: 180,
              maximum: 10000,
            },
            disable_cards: { type: "boolean" },
            safety_mode: { enum: ["off", "moderate", "strict"] },
          },
          required: ["query"],
        },
      }),
      capability: {
        name: "web.search",
        input: (asked) => ({
          body: { query: asked.query, max_results: asked.limit },
        }),
        output: ({ response }) => ({
          results: pagesOf(
            at(response.body, "results"),
            // Its `description` is the page's own, and often empty; `snippet` is what matched.
            { url: "url", title: "title", snippet: ["snippet", "description"] },
          ),
        }),
      },
      noResult: { ...emptyAt("results"), billed: true },
      output: {
        type: "object",
        properties: {
          query: { type: "string" },
          mode: { type: "string" },
          results: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                url: { type: "string" },
                snippet: { type: "string" },
                published_at: { type: "string" },
                acquired_at: { type: "string" },
              },
              required: ["title", "url"],
            },
          },
        },
        required: ["results"],
      },
      request: { method: "POST", path: "/v1/search" },
    },
    {
      name: "fetch",
      meta: {
        summary:
          "A web page as markdown, or the part of it that a prompt asks for.",
        description:
          "Reads the page at `url` and returns its main text as markdown, with the navigation and boilerplate stripped, with its final address after redirects, its `title`, `author` and `published_at` where it has them. `prompt` (up to 2000 characters) has a model read the page and return only its answer in `content`. `max_chars` caps `content` (50,000 by default) and `truncated` and `total_chars` say whether and by how much. Keenable returns its indexed copy if it has one and fetches the page otherwise, and `live` fetches the current version from the source.",
        notes: [
          "Keenable takes credits from the team's own account, and a page that no longer exists is a 404.",
        ],
      },
      examples: [
        { input: { query: { url: "https://example.com" } } },
        {
          input: {
            query: {
              url: "https://example.com",
              prompt: "List the headings of the page.",
              live: true,
            },
          },
        },
      ],
      effect: "read",
      usage: METERED,
      cost: COST,
      input: parameters({
        query: {
          url: { type: "string", format: "url" },
          max_chars: { type: "integer", minimum: 1 },
          live: { type: "boolean" },
          prompt: { type: "string", minLength: 1, maxLength: 2000 },
        },
        required: ["url"],
      }),
      capability: {
        name: "web.page.read",
        input: (asked) => ({ query: { url: asked.url } }),
        output: ({ response }) => ({ content: at(response.body, "content") }),
      },
      noResult: emptyAt("content"),
      output: {
        type: "object",
        properties: {
          url: { type: "string" },
          content: { type: "string" },
          truncated: { type: "boolean" },
          total_chars: { type: "integer" },
          title: { type: "string" },
          author: { type: "string" },
          published_at: { type: "string" },
        },
        required: ["url", "content"],
      },
      request: { method: "GET", path: "/v1/fetch" },
    },
    {
      name: "feedback",
      meta: {
        summary: "Tell Keenable how relevant the results of a search were.",
        description:
          "Sends Keenable a score and a comment about each result address of a query, as the reference gives it (a query and a list of `url`, `score` and `comment`).",
        notes: [
          "It is sent to Keenable and is not undone, and the query and the addresses in it are Keenable's to keep.",
        ],
      },
      examples: [
        {
          input: {
            body: {
              query: "post-training quantization LLM",
              relevance: [
                {
                  url: "https://arxiv.org/abs/2611.00286",
                  score: 1,
                  comment: "Directly on the topic.",
                },
              ],
            },
          },
        },
      ],
      effect: "write",
      input: parameters({
        body: {
          type: "object",
          properties: {
            query: { type: "string", minLength: 1 },
            relevance: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  url: { type: "string", minLength: 1 },
                  score: { type: "number" },
                  comment: { type: "string" },
                },
                required: ["url", "score", "comment"],
              },
              minItems: 1,
            },
          },
          required: ["query", "relevance"],
        },
      }),
      output: {
        type: "object",
        properties: { message: { type: "string" } },
        required: ["message"],
      },
      request: { method: "POST", path: "/v1/feedback" },
    },
  ],
};
