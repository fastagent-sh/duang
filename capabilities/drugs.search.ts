import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every drug label / regulatory database search has in common: a brand or generic drug name
// query in, and matching FDA drug labels with brand/generic names, manufacturer, and indications out.
export const drugsSearch: CapabilityDefinition = {
  name: "drugs.search",
  meta: {
    title: "Search FDA drug labels",
    topics: ["papers"],
    subject: "healthcare",
    summary:
      "Search official FDA drug product labels (OpenFDA) by brand or generic name with manufacturer, indications, and warnings.",
    description:
      "Asks the drug regulatory providers that serve it for approved drug labels matching `query` (brand or generic name, such as `advil` or `ibuprofen`), up to `limit` labels (5 unless another is given). Returns `drugs`, each with `brand_name`, and where available `generic_name`, `manufacturer`, `route`, `product_type`, `indications`, `warnings` and `effective_date`. A query with no matching labels ends with no result.",
    notes: ["Informational FDA label data only; not medical advice."],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 2 },
      limit: { type: "integer", minimum: 1, maximum: 25 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      drugs: {
        type: "array",
        items: {
          type: "object",
          properties: {
            brand_name: { type: "string" },
            generic_name: { type: "string" },
            manufacturer: { type: "string" },
            route: { type: "string" },
            product_type: { type: "string" },
            indications: { type: "string" },
            warnings: { type: "string" },
            effective_date: { type: "string" },
          },
          required: ["brand_name"],
        },
      },
    },
    required: ["drugs"],
  },
  examples: [
    { input: { query: "advil", limit: 3 } },
    { input: { query: "ibuprofen", limit: 5 } },
  ],
};
