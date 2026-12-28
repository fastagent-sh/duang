import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches prediction markets has in common: words in, and the markets
// found out, each a question with the outcomes it can resolve to and what each is trading at, which
// is the market's probability for it. What a provider adds (the order book, the traders, the
// resolution source, the tick size) is named and shaped by the provider, so it is not here.
export const predictionMarketsSearch: CapabilityDefinition = {
  name: "prediction.markets.search",
  meta: {
    title: "Search prediction markets",
    topics: ["prediction-markets"],
    subject: "prediction-markets",
    summary:
      "Prediction markets that match a topic, with what each outcome trades at.",
    description:
      "Asks the providers that serve it, one after another, for prediction markets that match `query`, best match first, up to `limit` of them (10 unless another is given). Returns `markets`, each with its `question`, the `outcomes` it can resolve to with the `price` of each between 0 and 1 (the market's probability for it) and, where the provider says them, the `url` of its page, its `volume_usd`, when it `closes_at` and whether it is `open`. Words that match nothing are not an error: the call ends with no result.",
    notes: [
      "A price is what the outcome last traded at, or the middle of what buyers and sellers offer, so it can be a few points off for a market that is thin.",
      "A market that has closed is listed with its final prices unless the provider is asked for open ones only.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      markets: {
        type: "array",
        items: {
          type: "object",
          properties: {
            question: { type: "string" },
            url: { type: "string" },
            outcomes: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  label: { type: "string" },
                  price: { type: "number" },
                },
                required: ["label"],
              },
            },
            volume_usd: { type: "number" },
            closes_at: { type: "string" },
            open: { type: "boolean" },
          },
          required: ["question"],
        },
      },
    },
    required: ["markets"],
  },
  examples: [
    { input: { query: "fed rate" } },
    { input: { query: "world cup winner", limit: 5 } },
  ],
};
