import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider of Amazon's search autocomplete has in common: a query prefix and optional
// two-letter country in, and the search suggestions Amazon offers out.
export const amazonAutocompleteSuggest: CapabilityDefinition = {
  name: "amazon.autocomplete.suggest",
  meta: {
    title: "Get Amazon search suggestions",
    topics: ["ecommerce"],
    subject: "amazon",
    summary: "Fetch Amazon search-box keyword suggestions for a query prefix.",
    description:
      "Asks the providers that serve it, one after another, for the completions Amazon's search box offers for `query` in two-letter `country` (`US` by default). Returns `suggestions`, each a search term as a shopper would type it. A query with no suggestions ends with no result.",
    notes: [
      "Pair with `amazon.products.search` to inspect the top listings for each suggested query.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      suggestions: { type: "array", items: { type: "string" } },
    },
    required: ["suggestions"],
  },
  examples: [
    { input: { query: "wireless", country: "US" } },
    { input: { query: "coffee", country: "GB" } },
  ],
};
