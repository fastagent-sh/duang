import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches statutory law has in common: a legal query and optional limit,
// and matching statutes with citation, title, jurisdiction, corpus, year and excerpt.
export const legalStatutesSearch: CapabilityDefinition = {
  name: "legal.statutes.search",
  meta: {
    title: "Search US statutes and legal codes",
    topics: ["papers"],
    subject: "legal",
    summary:
      "Search US federal and state statutory codes with official citations and text excerpts.",
    description:
      "Asks the providers that serve it, one after another, for statutes matching `query`, up to `limit` results (10 unless another is given). Returns `statutes`, each with `citation`, `title`, and where available `jurisdiction`, `corpus`, `year` and `excerpt`. A query that finds nothing ends with no result.",
    notes: [
      "Results are informational statutory references and not legal advice.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      statutes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            citation: { type: "string" },
            title: { type: "string" },
            jurisdiction: { type: "string" },
            corpus: { type: "string" },
            year: { type: "integer" },
            excerpt: { type: "string" },
          },
          required: ["citation", "title"],
        },
      },
    },
    required: ["statutes"],
  },
  examples: [
    { input: { query: "civil action for deprivation of rights", limit: 3 } },
    { input: { query: "fair use copyright" } },
  ],
};
