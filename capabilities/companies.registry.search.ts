import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches official corporate registry / legal entity records has in
// common: a name, registration number, or LEI query in (plus optional country and limit), and
// matching legal entities with official identifiers, jurisdiction, status, and headquarters out.
export const companiesRegistrySearch: CapabilityDefinition = {
  name: "companies.registry.search",
  meta: {
    title: "Search official company registries (LEI)",
    topics: ["gtm"],
    subject: "companies",
    summary:
      "Search global legal entity registries (GLEIF LEI) by company name, registration number, or LEI code.",
    description:
      "Asks the providers that serve it, one after another, for official legal entity registrations matching `query` (a company name, registration identifier, or 20-character LEI), optionally narrowed by ISO 2-letter `country` (such as `US`, `GB`, `NL`), up to `limit` entities (10 unless another is given). Returns `entities`, each with `lei`, `legal_name`, and where available `status`, `jurisdiction`, `country`, `city`, `registration_id`, `legal_form`, `registered_at` and `next_renewal_at`. A query that finds no entity ends with no result.",
    notes: [
      "Returns authoritative legal entity registrations rather than marketing profiles.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 2 },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      entities: {
        type: "array",
        items: {
          type: "object",
          properties: {
            lei: { type: "string" },
            legal_name: { type: "string" },
            status: { type: "string" },
            jurisdiction: { type: "string" },
            country: { type: "string" },
            city: { type: "string" },
            registration_id: { type: "string" },
            legal_form: { type: "string" },
            registered_at: { type: "string" },
            next_renewal_at: { type: "string" },
          },
          required: ["lei", "legal_name"],
        },
      },
    },
    required: ["entities"],
  },
  examples: [
    { input: { query: "Stripe", limit: 3 } },
    { input: { query: "Apple Inc", country: "US", limit: 5 } },
  ],
};
