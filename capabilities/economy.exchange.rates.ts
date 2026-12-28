import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const economyExchangeRates: CapabilityDefinition = {
  name: "economy.exchange.rates",
  meta: {
    title: "Get currency exchange rates",
    topics: ["economy"],
    subject: "economy",
    summary:
      "Fetch live or historical central-bank foreign exchange reference rates for a base currency.",
    description:
      "Asks the providers that serve it, one after another, for foreign exchange reference rates converted from `base` (ISO 4217 three-letter currency code, defaulting to `EUR`) optionally filtered to `symbols` (comma-separated or array of currency codes) and scaled by `amount` (default `1`). Returns `base`, `date`, `amount`, and `rates` mapping each currency code to its numeric exchange rate.",
    notes: [
      "Backed by European Central Bank reference rates via Frankfurter with no API key required.",
    ],
  },
  input: {
    type: "object",
    properties: {
      base: { type: "string", pattern: "^[A-Za-z]{3}$" },
      symbols: {
        type: "array",
        items: { type: "string", pattern: "^[A-Za-z]{3}$" },
        minItems: 1,
        maxItems: 50,
      },
      amount: { type: "number", exclusiveMinimum: 0 },
    },
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      base: { type: "string" },
      date: { type: "string" },
      amount: { type: "number" },
      rates: {
        type: "object",
        additionalProperties: { type: "number" },
      },
    },
    required: ["base", "date", "rates"],
  },
  examples: [
    { input: { base: "USD", symbols: ["EUR", "GBP", "JPY", "CNY"] } },
    { input: { base: "EUR", amount: 100, symbols: ["USD"] } },
  ],
};
