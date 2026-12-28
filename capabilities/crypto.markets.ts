import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that ranks coins by market cap has in common: the coins in order, each with
// its rank, ticker symbol, name, price in dollars, market cap, trading volume of the day and how
// much the price moved in the day. What a provider adds (the supply, the all-time high, the
// category) is named and shaped by the provider, so it is not here.
export const cryptoMarkets: CapabilityDefinition = {
  name: "crypto.markets",
  meta: {
    title: "List the largest coins by market cap",
    topics: ["crypto"],
    subject: "crypto",
    summary:
      "The coins with the largest market cap, with price, volume and the day's change.",
    description:
      "Asks the providers that serve it, one after another, for the coins with the largest market cap, the largest first, up to `limit` of them (20 unless another is given). Returns `coins`, each with its `rank`, ticker `symbol` and `name` and, where the provider says them, its `price_usd`, `market_cap_usd`, `volume_24h_usd` and the percent it moved in 24 hours (`change_24h_pct`).",
    notes: [
      "A provider counts the market cap in its own way, so ranks beyond the first few can differ.",
      "A ticker is not unique: two coins can have one.",
    ],
  },
  input: {
    type: "object",
    properties: {
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      coins: {
        type: "array",
        items: {
          type: "object",
          properties: {
            rank: { type: "integer" },
            symbol: { type: "string" },
            name: { type: "string" },
            price_usd: { type: "number" },
            market_cap_usd: { type: "number" },
            volume_24h_usd: { type: "number" },
            change_24h_pct: { type: "number" },
          },
          required: ["symbol", "name"],
        },
      },
    },
    required: ["coins"],
  },
  examples: [{ input: {} }, { input: { limit: 5 } }],
};
