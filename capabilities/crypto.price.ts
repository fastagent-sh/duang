import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that quotes a coin has in common: the coin's ticker symbol and the currency it
// is priced in, and the last price out. What a provider adds (the day's change, its volume, a market
// cap, the exchange it is from) is named and shaped differently from one provider to the next, so
// it is not here; a caller who wants it asks for the provider's own answer.
export const cryptoPrice: CapabilityDefinition = {
  name: "crypto.price",
  meta: {
    title: "Get a coin's price",
    topics: ["crypto"],
    subject: "crypto",
    summary: "The last price of a coin in a currency, such as BTC in USD.",
    description:
      "Asks the providers that serve it, one after another, for the last price of the coin with this ticker `symbol`, such as `BTC` or `ETH`, in `currency` (`USD` unless another is given, such as `EUR`). Returns the `price` as a number, with the `symbol` and `currency` it is for. A coin that a provider does not list, or has no market in that currency, is not an error: the next provider is asked, and when none lists it the call ends with no result.",
    notes: [
      "Exchanges quote a dollar price in USDT, a token worth a dollar, and the price is that one for them.",
      "A ticker is not unique: a provider that is not an exchange prices the best known coin that has it.",
    ],
  },
  input: {
    type: "object",
    properties: {
      symbol: { type: "string", pattern: "^[A-Za-z0-9]{2,12}$" },
      currency: { type: "string", pattern: "^[A-Za-z]{3,5}$" },
    },
    required: ["symbol"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      price: { type: "number" },
      symbol: { type: "string" },
      currency: { type: "string" },
    },
    required: ["price"],
  },
  examples: [
    { input: { symbol: "BTC" } },
    { input: { symbol: "ETH", currency: "EUR" } },
  ],
};
