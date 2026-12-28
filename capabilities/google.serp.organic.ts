import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider of Google search results has in common: a query, optionally the country, the
// language and the place it is asked from, and the organic results in the order Google ranked them.
// The other sections of a results page (ads, the knowledge graph, related questions) are named and
// shaped differently from one provider to the next, so they are not here; a caller who wants them
// asks for the provider's own answer.
export const googleSerpOrganic: CapabilityDefinition = {
  name: "google.serp.organic",
  meta: {
    title: "Get Google search results",
    topics: ["seo", "web"],
    subject: "google-search",
    summary: "The top organic Google results for a search query.",
    description:
      "Asks the providers that serve it, one after another, for what Google shows for a query. Returns the organic results: position, title, link and snippet of each, in ranked order. `country` and `language` are two-letter codes (`de`, `fr`), and `location` is a place name such as `Berlin, Germany`. A query with no results is not an error: the call ends with no result.",
    notes: [
      "A provider takes a credit or its price for every search, including one that finds nothing.",
      "Results change by the hour, by place and by who asks, so two providers will not return the same list.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      country: { type: "string", minLength: 2, maxLength: 2 },
      language: { type: "string", minLength: 2, maxLength: 2 },
      location: { type: "string", minLength: 1 },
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
            position: { type: "integer" },
            title: { type: "string" },
            link: { type: "string" },
            snippet: { type: "string" },
          },
          required: ["title", "link"],
        },
      },
    },
    required: ["results"],
  },
  examples: [
    { input: { query: "coffee roasters" } },
    {
      input: {
        query: "coffee roasters",
        country: "de",
        language: "de",
        location: "Berlin, Germany",
      },
    },
  ],
};
