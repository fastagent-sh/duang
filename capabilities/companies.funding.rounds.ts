import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider of a company's funding history has in common: the company's domain in, and its
// rounds out, each with its stage, its date and how much it raised. The investors, the valuation's
// terms and the articles are named and shaped by each provider, so they are not here.
export const companiesFundingRounds: CapabilityDefinition = {
  name: "companies.funding.rounds",
  meta: {
    title: "List a company's funding rounds",
    topics: ["gtm"],
    subject: "companies",
    summary:
      "The funding rounds a company has raised, with their stages, dates and amounts.",
    description:
      "Asks the providers that serve it, one after another, for the funding rounds of the company with this `domain`, such as `stripe.com`, and returns `rounds`, each with its `stage` (`Seed`, `Series A`) and, where the provider says them, its `date`, the `amount_usd` raised and the `valuation_usd` after it. `limit` is how many rounds, up to 50 (10 unless another is given). A company with no round on record is not an error: the call ends with no result.",
    notes: [
      "A provider counts the amount of a round as it was reported, which may be a range or a total that includes an extension.",
      "A provider takes credits or its price for each round it returns.",
    ],
  },
  input: {
    type: "object",
    properties: {
      domain: { type: "string", minLength: 3 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      rounds: {
        type: "array",
        items: {
          type: "object",
          properties: {
            stage: { type: "string" },
            date: { type: "string" },
            amount_usd: { type: "number" },
            valuation_usd: { type: "number" },
          },
          required: ["stage"],
        },
      },
    },
    required: ["rounds"],
  },
  examples: [
    { input: { domain: "stripe.com" } },
    { input: { domain: "openai.com", limit: 5 } },
  ],
};
