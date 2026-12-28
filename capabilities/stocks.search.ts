import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that finds the ticker symbol of a listed company by its name has in common: a
// name or a ticker in, and the symbols that match out, each with the company's name. What a provider
// adds (the sector, a score, the price now) is named and shaped by the provider, so it is not here.
export const stocksSearch: CapabilityDefinition = {
  name: "stocks.search",
  meta: {
    title: "Find a stock's ticker symbol",
    topics: ["stocks"],
    subject: "stocks",
    summary:
      "The ticker symbols of listed companies that match a name or a ticker.",
    description:
      "Asks the providers that serve it, one after another, for the listed companies that match `query`, a name or a ticker such as `apple` or `NVDA`, best match first, up to `limit` of them (10 unless another is given). Returns `results`, each with its `symbol` and the company's `name` and, where the provider says them, the `exchange` it is listed on and the `type` of the instrument (`EQUITY`, `ETF`). A query that matches nothing is not an error: the next provider is asked, and when none finds any the call ends with no result.",
    notes: [
      "A provider that covers the world's exchanges also lists funds, futures and currencies; one that is the register of a country lists only its companies.",
      "Symbols are written as the provider writes them: a listing on a foreign exchange may carry a suffix such as `.TO`.",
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
            symbol: { type: "string" },
            name: { type: "string" },
            exchange: { type: "string" },
            type: { type: "string" },
          },
          required: ["symbol", "name"],
        },
      },
    },
    required: ["results"],
  },
  examples: [
    { input: { query: "apple" } },
    { input: { query: "NVDA", limit: 3 } },
  ],
};
