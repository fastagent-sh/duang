import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that gives a coin's price history in candles has in common: the coin, the
// currency, how long a candle is and how many, and for each candle when it opened and its open,
// high, low, close and volume. What a provider adds (the number of trades, the volume in the
// currency) is named and shaped differently from one provider to the next, so it is not here.
export const cryptoCandles: CapabilityDefinition = {
  name: "crypto.candles",
  meta: {
    title: "Get a coin's price history",
    topics: ["crypto"],
    subject: "crypto",
    summary: "Candles (open, high, low, close, volume) of a coin's price.",
    description:
      "Asks the providers that serve it, one after another, for the latest candles of the coin with this ticker `symbol`, such as `BTC`, in `currency` (`USD` unless another is given). `interval` is how long one candle is: `1m`, `5m`, `15m`, `1h`, `4h`, `1d` or `1w` (`1d` unless given); a provider that does not have that length is passed over. `limit` is how many candles, up to 300 (100 unless given). Returns `candles`, the oldest first, each with the time it opened as an ISO 8601 date and time in UTC. A coin that no provider lists ends the call with no result.",
    notes: [
      "`volume` is in the coin, not in the currency.",
      "Exchanges quote a dollar price in USDT, a token worth a dollar, and the candles are those.",
      "The last candle is the one still open.",
    ],
  },
  input: {
    type: "object",
    properties: {
      symbol: { type: "string", pattern: "^[A-Za-z0-9]{2,12}$" },
      currency: { type: "string", pattern: "^[A-Za-z]{3,5}$" },
      interval: { enum: ["1m", "5m", "15m", "1h", "4h", "1d", "1w"] },
      limit: { type: "integer", minimum: 1, maximum: 300 },
    },
    required: ["symbol"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      candles: {
        type: "array",
        items: {
          type: "object",
          properties: {
            time: { type: "string" },
            open: { type: "number" },
            high: { type: "number" },
            low: { type: "number" },
            close: { type: "number" },
            volume: { type: "number" },
          },
          required: ["time", "open", "high", "low", "close"],
        },
      },
    },
    required: ["candles"],
  },
  examples: [
    { input: { symbol: "BTC" } },
    { input: { symbol: "ETH", currency: "EUR", interval: "1h", limit: 24 } },
  ],
};
