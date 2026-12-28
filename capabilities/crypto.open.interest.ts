import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every exchange that lists a perpetual swap has in common for its open interest: the coin it
// is on and how much of the coin is in open contracts. What an exchange adds (the contracts, a
// history, the long and short accounts) is named and shaped by each, so it is not here.
export const cryptoOpenInterest: CapabilityDefinition = {
  name: "crypto.open.interest",
  meta: {
    title: "Get a perpetual's open interest",
    topics: ["crypto"],
    subject: "crypto",
    summary:
      "How much of a coin is in the open contracts of its USDT-margined perpetual swap.",
    description:
      "Asks the exchanges that serve it, one after another, for the open interest of the USDT-margined perpetual swap of the coin with this ticker `symbol`, such as `BTC`. Returns `open_interest`, the amount of the coin that is in open contracts, and `open_interest_usd` where the exchange says what it is worth. A coin that an exchange has no perpetual for is not an error: the next is asked, and when none has one the call ends with no result.",
    notes: [
      "Each exchange counts only its own contracts, so open interest is the exchange's and not the market's.",
    ],
  },
  input: {
    type: "object",
    properties: {
      symbol: { type: "string", pattern: "^[A-Za-z0-9]{2,12}$" },
    },
    required: ["symbol"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      open_interest: { type: "number" },
      open_interest_usd: { type: "number" },
      symbol: { type: "string" },
    },
    required: ["open_interest"],
  },
  examples: [{ input: { symbol: "BTC" } }, { input: { symbol: "SOL" } }],
};
