import {
  at,
  filled,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { SEARCH_USAGE } from "./engine";
import newsSearchFixture from "./fixtures/news-search.json" with {
  type: "json",
};
import { logo } from "./logo";
import { mapsOperations } from "./maps";
import { marketplaceOperations } from "./marketplaces";
import { researchOperations } from "./research";
import { reviewsOperations } from "./reviews";
import { suggestOperations } from "./suggest";
import { verticalOperations } from "./verticals";

// SerpApi returns Google search results as JSON across 14 read-only Google engines. Every 2xx
// response (including empty result sets, confirmed against `/account.json` with a live key) counts
// as one search; 4xx/5xx errors count none.
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an invalid key is HTTP
// 401 (read as a refused credential by default); `search-no-result`, `maps-place`, and
// `trends-interest-over-time-compared` were recorded with a live key alongside the keyless `coffee`
// fixtures. A search with no results is HTTP 200 with `error: "Google hasn't returned any results
// for this query."` and still consumes one search (`noResult.billed = true`). HTTP 429 covers both
// the hourly throughput cap and an exhausted monthly quota, so it is mapped to `rate_limited`.
//
// Every engine is the same request with another `engine=` in the query, which an operation says
// as a fixed query parameter. Web search is here in full; the other engines are described by
// engine.ts, one file for each group of them.
export const serpapi: ProviderDefinition = {
  name: "serpapi",
  meta: {
    title: "SerpApi",
    topics: ["web", "seo"],
    kind: "data",
    logo,
    summary: "Google search results as JSON.",
    homepage: "https://serpapi.com",
    ask: [
      {
        say: "What does Google show for “coffee”? List the titles and links.",
        operation: "search",
      },
      {
        say: "What is in the Google News results for “coffee”?",
        operation: "news-search",
        sample: sampleOf(newsSearchFixture),
        reply:
          "## Coffee in the news\n\n| Story | Source | Date |\n|---|---|---|\n| Dutch Bros made all of its execs do a two-week bootcamp where they learned how to pour drinks | Fortune | 8 Nov |\n| Caffeine off the clock: six ways baristas make coffee at home (and one they all hate) | The Guardian | 8 Nov |\n| Drinking 2–3 cups of coffee a day linked to dramatically lower dementia risk | Science Daily | 7 Nov |\n\nWant me to read the Science Daily piece and summarize the findings?",
      },
    ],
    keySource: {
      url: "https://serpapi.com/manage-api-key",
      steps: [
        "Sign in to SerpApi and open the API key page.",
        "Copy your private API key.",
      ],
    },
  },
  hosts: ["https://serpapi.com"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "query", name: "api_key", value: "{key}" }] },
  // The hourly limit or a plan with no searches left, not a refusal of the key.
  failure: ({ response }) =>
    response.status === 429 ? "rate_limited" : undefined,
  operations: [
    {
      name: "search",
      meta: {
        summary: "Google web search results for a query, as JSON.",
        description:
          "Searches Google and returns the organic results: position, title, link and snippet of each, with the other sections of the page (knowledge graph, related questions, local results) when it has them. Give `gl` and `hl` for the country and the language, `location` for a place (a city, such as `Austin, Texas, United States`), `google_domain` for the Google site, and `device` for the kind of browser. The `next_page` of the answer is the request for the next ten results.",
        notes: [
          "SerpApi counts a search against the team's own plan, unless the same search was made within the last hour: that is served from its cache for free. `no_cache` forces a fresh search.",
          "The plan has an hourly limit on searches, and SerpApi answers 429 past it and also when the plan has no searches left.",
        ],
      },
      examples: [
        { input: { query: { q: "coffee roasters" } } },
        {
          input: {
            query: {
              q: "coffee roasters",
              location: "Berlin, Germany",
              gl: "de",
              hl: "de",
            },
          },
        },
      ],
      effect: "read",
      usage: SEARCH_USAGE,
      input: parameters({
        query: {
          q: { type: "string", minLength: 1 },
          location: { type: "string", minLength: 1 },
          gl: { type: "string", minLength: 2, maxLength: 2 },
          hl: { type: "string", minLength: 2, maxLength: 2 },
          google_domain: { type: "string", minLength: 1 },
          device: { enum: ["desktop", "tablet", "mobile"] },
          start: { type: "integer", minimum: 0 },
          no_cache: { type: "boolean" },
        },
        required: ["q"],
      }),
      capability: {
        name: "google.serp.organic",
        input: (asked) => ({
          query: {
            q: asked.query,
            location: asked.location,
            gl: asked.country,
            hl: asked.language,
          },
        }),
        output: ({ response }) => ({
          results: at(response.body, "organic_results"),
        }),
      },
      // A miss is a 200 with an error that says so, and SerpApi still counts it as one search.
      noResult: {
        when: ({ response }) =>
          response.status === 200 &&
          at(response.body, "error") ===
            "Google hasn't returned any results for this query.",
        billed: true,
      },
      // The next page is ten results further, for as long as SerpApi offers one.
      pagination: {
        next: ({ input, response }) =>
          filled(at(response.body, "serpapi_pagination", "next"))
            ? {
                query: {
                  ...input.query,
                  start:
                    (typeof input.query.start === "number"
                      ? input.query.start
                      : 0) + 10,
                },
              }
            : null,
      },
      // Only what every recorded success had; SerpApi adds sections that appear for some queries.
      output: {
        type: "object",
        properties: {
          organic_results: {
            type: "array",
            items: {
              type: "object",
              properties: {
                position: { type: "integer" },
                title: { type: "string" },
                link: { type: "string" },
                snippet: { type: "string" },
              },
              required: ["title", "link"],
            },
          },
        },
        required: ["organic_results"],
      },
      request: {
        method: "GET",
        path: "/search.json",
        query: { engine: "google" },
      },
    },
    ...mapsOperations,
    ...suggestOperations,
    ...verticalOperations,
    ...researchOperations,
    ...reviewsOperations,
    ...marketplaceOperations,
  ],
};
