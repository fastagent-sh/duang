import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every exchange that lists a perpetual swap has in common for its funding rate: the coin it is
// on, the rate that longs pay shorts (a negative rate is shorts paying longs) for one funding
// period, and when the next period settles. The length of the period, the cap of the rate and the
// premium it is made from are named and shaped by each exchange, so they are not here.
export const cryptoFundingRate: CapabilityDefinition = {
  name: "crypto.funding.rate",
  meta: {
    title: "Get a perpetual's funding rate",
    topics: ["crypto"],
    subject: "crypto",
    summary: "The funding rate of a coin's USDT-margined perpetual swap.",
    description:
      "Asks the exchanges that serve it, one after another, for the funding rate of the USDT-margined perpetual swap of the coin with this ticker `symbol`, such as `BTC`. Returns `rate`, what longs pay shorts at the next settlement as a fraction (0.0001 is 0.01%), and `next_funding_at` where the exchange says it. A coin that an exchange has no perpetual for is not an error: the next is asked, and when none has one the call ends with no result.",
    notes: [
      "A funding period is eight hours on most exchanges but not on all, so two rates are comparable only per period, not per day.",
      "One exchange gives the rate of the period that is under way and another the rate of the period that last settled, which are near each other and not the same.",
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
      rate: { type: "number" },
      symbol: { type: "string" },
      next_funding_at: { type: "string" },
    },
    required: ["rate"],
  },
  examples: [{ input: { symbol: "BTC" } }, { input: { symbol: "ETH" } }],
};
