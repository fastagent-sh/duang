import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const predictionMarketsList: CapabilityDefinition = {
  name: "prediction.markets.list",
  meta: {
    title: "List prediction markets",
    topics: ["prediction-markets"],
    subject: "prediction-markets",
    summary:
      "List live or settled prediction market contracts with yes/no prices, volume, open interest, and close time.",
    description:
      "Lists prediction market contracts filtered by `status` (defaults to `open`) or optional `series_ticker`, with cursor pagination (`cursor`). Returns `markets`, each with its contract ticker, question, category, URL, implied yes/no probability prices between 0 and 1, traded volume, open interest, and close timestamp.",
  },
  examples: [
    { input: { status: "open", limit: 10 } },
    { input: { status: "open", series_ticker: "KXFED", limit: 5 } },
  ],
  input: {
    type: "object",
    properties: {
      status: {
        type: "string",
        enum: ["open", "closed", "settled"],
      },
      series_ticker: { type: "string", minLength: 1 },
      cursor: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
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
            ticker: { type: "string", minLength: 1 },
            event_ticker: { type: "string" },
            question: { type: "string", minLength: 1 },
            category: { type: "string" },
            url: { type: "string", minLength: 1 },
            yes_price: { type: "number" },
            no_price: { type: "number" },
            volume: { type: "number" },
            open_interest: { type: "number" },
            closes_at: { type: "string" },
            status: { type: "string" },
          },
          required: ["ticker", "question", "url"],
          additionalProperties: false,
        },
      },
      next_cursor: { type: "string" },
    },
    required: ["markets"],
    additionalProperties: false,
  },
};
