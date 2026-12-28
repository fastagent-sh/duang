import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that quotes a stock or ETF has in common: the ticker symbol in, and the
// latest price, previous close, and daily change out.
export const stocksQuote: CapabilityDefinition = {
  name: "stocks.quote",
  meta: {
    title: "Get a stock quote",
    topics: ["stocks"],
    subject: "stocks",
    summary:
      "The latest market price and daily change of a stock or ETF ticker.",
    description:
      "Asks the providers that serve it, one after another, for the latest quote of the ticker `symbol` (such as `AAPL` or `MSFT`). Returns `symbol` and `price`, plus `previous_close`, `change`, `change_pct` and `observed_at` where the provider has them. An unknown ticker ends with no result.",
    notes: [
      "Free market feeds may be delayed by up to 15 minutes depending on the exchange.",
    ],
  },
  input: {
    type: "object",
    properties: {
      symbol: { type: "string", pattern: "^[A-Za-z0-9^=.-]{1,20}$" },
    },
    required: ["symbol"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      symbol: { type: "string" },
      price: { type: "number" },
      previous_close: { type: "number" },
      change: { type: "number" },
      change_pct: { type: "number" },
      observed_at: { type: "string" },
    },
    required: ["symbol", "price"],
  },
  examples: [{ input: { symbol: "AAPL" } }, { input: { symbol: "MSFT" } }],
};
