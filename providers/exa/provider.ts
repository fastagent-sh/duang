import {
  type Answered,
  at,
  type CostDefinition,
  filled,
  type Input,
  type NoResultRule,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf, parameters } from "../input";
import { operationsOf } from "../openapi";
import { pagesOf } from "../serve";
import { generated } from "./generated";
import { logo } from "./logo";

// Exa searches the web by meaning and gives back pages with their text. Each response of search,
// find-similar, contents and answer says in `costDollars.total` what it charged, in dollars, which
// is what a call is metered by, in millionths of a dollar. The recordings show it to be the price
// list's: a search is $0.007 with ten results, and $0.010 more with twenty; a page of contents is
// $0.001; an answer is $0.005. The Websets, monitors, imports, batches and agent runs are not
// metered: they are the specification's own operations (see generate.ts), and what they cost is
// not in a response.
//
// Written from Exa's OpenAPI specification (exa-labs/openapi-spec) and checked against what could
// be recorded without a key (fixtures/): an invalid key is HTTP 401 with the tag INVALID_API_KEY,
// which the engine reads as a refused credential by default. A request with no key at all is
// answered 402 with the terms of x402, a pay-per-request protocol in stablecoins (seven tenths of
// a cent for a search, a tenth for a page's text), and not with a result; that is for a wallet,
// not for a team's connection, so it is not used. Exa checks the key before the request, so no
// success was seen: the shapes of the results, and of a search that finds nothing (taken to be a
// 200 with an empty `results`), are the specification's. `record.ts` records them when
// EXA_API_KEY is set. Search, find-similar, contents and answer are written by hand, with the
// capabilities they serve; Websets (with their searches, enrichments and items), monitors, imports,
// agent runs and batches are the specification's own operations (see generate.ts), read as a
// team's import of it is. Each of them starts work that runs for a while, and a `get` operation
// reads where it is. Not here: the webhooks and their events, the team's own account, and the
// stream of an agent run's events.
const MICRO = 1_000_000;

/** What Exa says it charged, in millionths of a dollar. */
const charged = ({ response }: Answered): number | null => {
  const said = at(response.body, "costDollars", "total");
  return typeof said === "number" ? Math.round(said * MICRO) : null;
};

/** Where Exa says what a call cost the account it was made with. */
const COST: CostDefinition = {
  amount: ({ response }) => {
    const said = at(response.body, "costDollars", "total");
    return typeof said === "number" ? said : null;
  },
  unit: "usd",
  fields: ["costDollars"],
};

/** Metered by what it charges, of which a call charges `most`, from the input. */
const metered = (most: (input: Input) => number): UsageDefinition => ({
  meters: { micro_usd: { estimate: most, count: charged } },
});

const bodyField = (input: Input, name: string): unknown => bodyOf(input)[name];

/** How many of the content types of a request are asked for: Exa charges a page for each. */
const contentTypes = (parts: Readonly<Record<string, unknown>>): number =>
  (parts.text === true ? 1 : 0) + (parts.highlights === true ? 1 : 0);

const resultsOf = (input: Input): number => {
  const asked = bodyField(input, "numResults");
  return typeof asked === "number" ? asked : 10;
};

const contentsPart = (input: Input): Readonly<Record<string, unknown>> => {
  const contents = bodyField(input, "contents");
  return contents !== null &&
    typeof contents === "object" &&
    !Array.isArray(contents)
    ? (contents as Readonly<Record<string, unknown>>)
    : {};
};

/**
 * A search: $0.015 at most for ten results (a deep search is $0.012 and the others less), a tenth
 * more for each result above ten, and a page's content types if they are asked for.
 */
const searchMost = (input: Input): number => {
  const results = resultsOf(input);
  return (
    15_000 +
    Math.max(0, results - 10) * 1_000 +
    results * contentTypes(contentsPart(input)) * 1_000
  );
};

/**
 * What an agent run charges at each fixed `effort`, in millionths of a dollar, which Exa charges
 * when the run is created and says in its `costDollars` then. `auto` and `ultra` are metered while
 * they run, up to a cap, so what they come to is not known when they are created: they are not
 * offered with a deployment's account, which a call that does not bound its cost is refused with.
 */
const AGENT_EFFORT: Readonly<Record<string, number>> = {
  minimal: 12_000,
  low: 25_000,
  medium: 100_000,
  high: 500_000,
  xhigh: 1_000_000,
};

const agentRunMost = (input: Input): number | null => {
  const effort = bodyField(input, "effort");
  return typeof effort === "string" ? (AGENT_EFFORT[effort] ?? null) : null;
};

/**
 * What a team that has the id of an agent run can do with it. Creating a run is charged; reading,
 * cancelling and stopping it are not. The list and the deletion of runs are not here: they are the
 * account's, not the run's, and are served only with a team's own connection.
 */
const AGENT_RUN: Readonly<Record<string, Partial<OperationDefinition>>> = {
  "create-agent-run": {
    usage: {
      meters: { micro_usd: { estimate: agentRunMost, count: charged } },
    },
    cost: COST,
  },
  "get-agent-run": { usage: {} },
  "cancel-agent-run": { usage: {} },
  "stop-agent-run": { usage: {} },
};

const SEARCH_FILTERS = {
  numResults: { type: "integer", minimum: 1, maximum: 100 },
  category: {
    enum: [
      "company",
      "publication",
      "news",
      "personal site",
      "financial report",
      "people",
    ],
  },
  includeDomains: {
    type: "array",
    items: { type: "string", minLength: 1 },
    maxItems: 1200,
  },
  excludeDomains: {
    type: "array",
    items: { type: "string", minLength: 1 },
    maxItems: 1200,
  },
  startPublishedDate: { type: "string", format: "date-time" },
  endPublishedDate: { type: "string", format: "date-time" },
} as const;

// What to bring back for each result besides its title and address. Left out, Exa gives only those.
const CONTENTS = {
  type: "object",
  properties: {
    text: { type: "boolean" },
    highlights: { type: "boolean" },
    livecrawl: { enum: ["never", "always", "fallback", "preferred"] },
    maxAgeHours: { type: "integer", minimum: -1, maximum: 720 },
  },
  additionalProperties: false,
} as const;

const RESULTS = {
  type: "object",
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        properties: {
          url: { type: "string" },
          title: { type: ["string", "null"] },
          publishedDate: { type: ["string", "null"] },
          author: { type: ["string", "null"] },
          text: { type: "string" },
          highlights: { type: "array", items: { type: "string" } },
        },
        required: ["url"],
      },
    },
  },
  required: ["results"],
} as const;

const MISS: NoResultRule = {
  when: ({ response }) => {
    const results = at(response.body, "results");
    return (
      response.status === 200 && Array.isArray(results) && results.length === 0
    );
  },
};

const contentsNote =
  "Exa charges for the contents asked for as well as for the search, and reports it in `costDollars`.";
export const exa: ProviderDefinition = {
  name: "exa",
  meta: {
    title: "Exa",
    topics: ["web"],
    kind: "data",
    logo,
    summary: "Search the web by meaning, and read the pages.",
    homepage: "https://exa.ai",
    ask: [
      {
        say: "Find articles that explain how vector databases work.",
        operation: "search",
        sample: {
          input: {
            body: {
              query: "articles that explain how vector databases work",
              numResults: 3,
            },
          },
          body: {
            results: [
              {
                url: "https://www.pinecone.io/learn/vector-database/",
                title: "What is a Vector Database & How Does it Work?",
                publishedDate: null,
                author: null,
              },
              {
                url: "https://www.cloudflare.com/learning/ai/what-is-vector-database/",
                title: "What is a vector database?",
                publishedDate: null,
                author: null,
              },
              {
                url: "https://www.ibm.com/think/topics/vector-database",
                title: "What is a vector database?",
                publishedDate: null,
                author: null,
              },
            ],
          },
        },
        reply:
          "## Explainers on vector databases\n\n| Article | Site |\n|---|---|\n| **What is a Vector Database & How Does it Work?** | pinecone.io |\n| **What is a vector database?** | cloudflare.com |\n| **What is a vector database?** | ibm.com |\n\nWant me to read all three and combine them into one explanation?",
      },
      {
        say: "Find companies similar to linear.app.",
        operation: "find-similar",
        sample: {
          input: {
            body: {
              url: "https://linear.app",
              numResults: 3,
              excludeSourceDomain: true,
            },
          },
          body: {
            results: [
              {
                url: "https://shortcut.com",
                title: "Shortcut: project management for software teams",
                publishedDate: null,
                author: null,
              },
              {
                url: "https://plane.so",
                title: "Plane: open-source project management",
                publishedDate: null,
                author: null,
              },
              {
                url: "https://asana.com",
                title: "Asana: work management platform",
                publishedDate: null,
                author: null,
              },
            ],
          },
        },
        reply:
          "## Companies like Linear\n\n| Company | What it is |\n|---|---|\n| **Shortcut** | Project management for software teams |\n| **Plane** | Open-source project management |\n| **Asana** | Work management platform |\n\nPlane is the only open-source option of the three.\n\nWant me to compare their pricing?",
      },
    ],
    keySource: {
      url: "https://dashboard.exa.ai/api-keys",
      steps: [
        "Sign in to the Exa dashboard and open the API keys page.",
        "Create a key and copy it.",
      ],
    },
  },
  hosts: ["https://api.exa.ai"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "header", name: "x-api-key", value: "{key}" }] },
  operations: [
    {
      name: "search",
      meta: {
        group: "Search",
        summary: "Web pages that match a query by meaning, as JSON.",
        description:
          "Searches the web and returns the pages found: address, title, publication date and author. Say what the search is for in `query`, in a sentence rather than keywords. `type` is `auto` (balanced, the default), `fast`, `instant` (lowest latency) or `deep` (slower and more thorough). `category` narrows to companies, news, people and the like, `includeDomains` and `excludeDomains` bound the sites, and `startPublishedDate` and `endPublishedDate` the dates. Give `contents` to bring back each page's `text` or its `highlights`, the passages that answer the query, in the same request.",
        notes: [contentsNote],
      },
      examples: [
        {
          input: {
            body: { query: "startups building open source search engines" },
          },
        },
        {
          input: {
            body: {
              query: "latest news on solid-state batteries",
              category: "news",
              numResults: 5,
              contents: { highlights: true },
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            query: { type: "string", minLength: 1 },
            type: { enum: ["auto", "fast", "instant", "deep"] },
            ...SEARCH_FILTERS,
            userLocation: { type: "string", minLength: 2, maxLength: 2 },
            moderation: { type: "boolean" },
            contents: CONTENTS,
          },
          required: ["query"],
        },
      }),
      capability: {
        name: "web.search",
        input: (asked) => ({
          body: { query: asked.query, numResults: asked.limit },
        }),
        // A search asked for no `contents` gives no passage of a page, and asking costs more.
        output: ({ response }) => ({
          results: pagesOf(at(response.body, "results"), {
            url: "url",
            title: "title",
          }),
        }),
      },
      noResult: MISS,
      output: RESULTS,
      usage: metered(searchMost),
      cost: COST,
      request: { method: "POST", path: "/search" },
    },
    {
      name: "find-similar",
      meta: {
        group: "Search",
        summary: "Web pages similar to a page, as JSON.",
        description:
          "Returns pages like the one at `url`: the same kind of site, subject or company. `excludeSourceDomain` leaves out the page's own site. The filters of `search` apply, and `contents` brings back each page's text or highlights.",
        notes: [contentsNote],
      },
      examples: [
        {
          input: { body: { url: "https://www.anthropic.com", numResults: 5 } },
        },
      ],
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            url: { type: "string", minLength: 3 },
            ...SEARCH_FILTERS,
            excludeSourceDomain: { type: "boolean" },
            contents: CONTENTS,
          },
          required: ["url"],
        },
      }),
      noResult: MISS,
      output: RESULTS,
      usage: metered(searchMost),
      cost: COST,
      request: { method: "POST", path: "/findSimilar" },
    },
    {
      name: "contents",
      meta: {
        group: "Contents",
        summary: "The text of web pages, from their addresses.",
        description:
          "Reads the pages at up to a hundred addresses and returns their `text` (the page as clean text), their `highlights`, or both. `livecrawl` is `never`, `fallback` (only when Exa has no copy), `preferred` or `always`, and `maxAgeHours` how old a copy may be. A page that could not be read is named in `statuses` with its error, and the rest still come back.",
        notes: [contentsNote],
      },
      examples: [
        { input: { body: { urls: ["https://example.com"], text: true } } },
        {
          input: {
            body: {
              urls: ["https://exa.ai/docs", "https://example.com"],
              text: true,
              livecrawl: "fallback",
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            urls: {
              type: "array",
              items: { type: "string", minLength: 1 },
              minItems: 1,
              maxItems: 100,
            },
            text: { type: "boolean" },
            highlights: { type: "boolean" },
            livecrawl: { enum: ["never", "always", "fallback", "preferred"] },
            maxAgeHours: { type: "integer", minimum: -1, maximum: 720 },
            subpages: { type: "integer", minimum: 0, maximum: 100 },
          },
          required: ["urls"],
        },
      }),
      capability: {
        name: "web.page.read",
        input: (asked) => ({ body: { urls: [asked.url], text: true } }),
        output: ({ response }) => ({
          content: at(response.body, "results", 0, "text"),
        }),
      },
      // A page that could not be read is named in `statuses` and has no text.
      noResult: {
        when: ({ response }) =>
          response.status === 200 &&
          !filled(at(response.body, "results", 0, "text")),
      },
      output: {
        ...RESULTS,
        properties: {
          ...RESULTS.properties,
          statuses: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                status: { type: "string" },
              },
              required: ["status"],
            },
          },
        },
      },
      // A page, and each of its subpages, for each content type: text is the default.
      usage: metered((input) => {
        const urls = bodyField(input, "urls");
        const subpages = bodyField(input, "subpages");
        const types = Math.max(1, contentTypes(bodyOf(input)));
        return (
          (Array.isArray(urls) ? urls.length : 1) *
          (1 + (typeof subpages === "number" ? subpages : 0)) *
          types *
          1_000
        );
      }),
      cost: COST,
      request: { method: "POST", path: "/contents" },
    },
    {
      name: "answer",
      meta: {
        group: "Answer",
        summary: "An answer to a question, with the pages it comes from.",
        description:
          "Searches the web and writes an answer to `query`, with the pages cited. `text` brings back the text of the cited pages, `model` is `exa` (the default), `exa-pro`, `exa-research` or `exa-fast`, and `systemPrompt` steers the answer.",
        notes: [
          "Exa charges for the search and for the answer, and reports it in `costDollars`.",
        ],
      },
      examples: [
        {
          input: {
            body: {
              query: "What is the boiling point of water on Mount Everest?",
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        body: {
          type: "object",
          properties: {
            query: { type: "string", minLength: 1 },
            text: { type: "boolean" },
            model: { enum: ["exa", "exa-pro", "exa-research", "exa-fast"] },
            systemPrompt: { type: "string", minLength: 1 },
          },
          required: ["query"],
        },
      }),
      output: {
        type: "object",
        properties: {
          answer: { type: ["string", "object"] },
          citations: {
            type: "array",
            items: {
              type: "object",
              properties: {
                url: { type: "string" },
                title: { type: ["string", "null"] },
              },
              required: ["url"],
            },
          },
        },
        required: ["answer"],
      },
      usage: metered(() => 5_000),
      cost: COST,
      request: { method: "POST", path: "/answer" },
    },
    ...operationsOf(generated).map((operation) => ({
      ...operation,
      ...AGENT_RUN[operation.name],
    })),
  ],
};
