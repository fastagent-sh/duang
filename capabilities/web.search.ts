import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches the web for a query has in common: a query, how many results
// to give, and the pages found, ranked, each with its address and title. Most also give a passage
// of each page, each under its own name (`snippet`, `description`, `content`, `highlight`,
// `excerpts`), which is what lets a caller choose a page without reading it, so it is here as
// `snippet` where the provider gives one. What else a provider adds (a relevance score, the page's
// text) is named and shaped by the provider, so it is not here; a caller who wants it asks for the
// provider's own answer. It is not for Google's own results, which are `google.serp.organic`: these providers
// search their own indexes, by meaning or by keyword, and rank in their own way.
export const webSearch: CapabilityDefinition = {
  name: "web.search",
  meta: {
    title: "Search the web",
    topics: ["web"],
    subject: "web",
    summary: "Search the web for pages that answer a query.",
    description:
      "Asks the providers that serve it, one after another, for web pages that match the query, and returns them ranked, each with its address, its title and, where the provider gives one, a `snippet`: a passage of the page, most often the part that matches the query, to choose by without reading the page. Say what is wanted in `query`, in a sentence or in keywords. `limit` is how many pages, up to 20; a provider may give fewer. A query that finds nothing is not an error: the call ends with no result. To read a page that was found, use `web.page.read`.",
    notes: [
      "Providers rank by their own measures, so two will not return the same pages in the same order.",
      "A provider takes credits or its price for every search, including one that finds nothing.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 20 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            url: { type: "string" },
            title: { type: ["string", "null"] },
            snippet: { type: "string" },
          },
          required: ["url"],
        },
      },
    },
    required: ["results"],
  },
  examples: [
    { input: { query: "startups building open source search engines" } },
    { input: { query: "how do solid-state batteries work", limit: 5 } },
  ],
};
