import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every public government spending / procurement award provider has in common: a keyword
// query (plus optional limit) in, and matching government contracts or awards out.
export const governmentContractsSearch: CapabilityDefinition = {
  name: "government.contracts.search",
  meta: {
    title: "Search US federal government contracts",
    topics: ["economy", "papers"],
    subject: "government",
    summary:
      "Search US federal procurement contracts and awards (USASpending.gov) by keyword.",
    description:
      "Asks the providers that serve it, one after another, for US federal contract awards matching `query` (such as a technology domain, vendor name, or program), up to `limit` awards (10 unless another is given). Returns `contracts`, each with `award_id`, `recipient`, and where available `amount_usd`, `agency`, `start_date`, `end_date` and `description`. A query that finds nothing ends with no result.",
    notes: [
      "Covers federal prime procurement contract awards indexed by USASpending.gov.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 2 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      contracts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            award_id: { type: "string" },
            recipient: { type: "string" },
            amount_usd: { type: "number" },
            agency: { type: "string" },
            start_date: { type: "string" },
            end_date: { type: "string" },
            description: { type: "string" },
          },
          required: ["award_id", "recipient"],
        },
      },
    },
    required: ["contracts"],
  },
  examples: [
    { input: { query: "artificial intelligence", limit: 3 } },
    { input: { query: "cybersecurity", limit: 10 } },
  ],
};
