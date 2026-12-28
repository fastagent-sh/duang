import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const complianceSanctionsSearch: CapabilityDefinition = {
  name: "compliance.sanctions.search",
  meta: {
    title: "Screen global sanctions, PEPs, and watchlists",
    topics: ["gtm"],
    subject: "compliance",
    summary:
      "Search global sanctions lists, politically exposed persons (PEPs), and debarment watchlists by person or organization name.",
    description:
      "Screens `query` (person, company, vessel, or organization name) against consolidated global sanctions, PEP, and compliance datasets. Optionally filter by `entity_type` (`Person`, `Company`, `Organization`, `LegalEntity`) or ISO country code. Returns matched `entities` with canonical ID, name, schema type, target status, countries, risk topics, source datasets, and reference URL.",
  },
  examples: [
    { input: { query: "Wagner Group", limit: 5 } },
    { input: { query: "Gazprom", entity_type: "Company", limit: 5 } },
  ],
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      entity_type: {
        type: "string",
        enum: ["Person", "Company", "Organization", "LegalEntity"],
      },
      country: {
        type: "string",
        minLength: 2,
        maxLength: 2,
        description: "Optional two-letter ISO country code filter.",
      },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      total: { type: "integer" },
      entities: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", minLength: 1 },
            name: { type: "string", minLength: 1 },
            entity_type: { type: "string" },
            target: { type: "boolean" },
            countries: { type: "array", items: { type: "string" } },
            topics: { type: "array", items: { type: "string" } },
            datasets: { type: "array", items: { type: "string" } },
            url: { type: "string", minLength: 1 },
            first_seen: { type: "string" },
            last_seen: { type: "string" },
          },
          required: ["id", "name", "url"],
          additionalProperties: false,
        },
      },
    },
    required: ["entities"],
    additionalProperties: false,
  },
};
