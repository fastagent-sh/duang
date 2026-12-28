import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonProductCompetitors: CapabilityDefinition = {
  name: "amazon.product.competitors",
  meta: {
    title: "Find competing Amazon ASINs",
    topics: ["ecommerce", "seo"],
    subject: "amazon",
    summary:
      "Identify competing Amazon products sharing ranked search keywords with a target ASIN.",
    description:
      "Finds Amazon ASINs competing for the same search keywords as `asin` in two-letter `country` (`US` by default), up to `limit` items (20 unless another is given). Returns `competitors`, each with `asin`, and where available `intersections`, `avg_position`, `ranked_keywords` and `search_volume`.",
  },
  input: {
    type: "object",
    properties: {
      asin: { type: "string", pattern: "^[A-Z0-9]{10}$" },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: ["asin"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      asin: { type: "string" },
      competitors: {
        type: "array",
        items: {
          type: "object",
          properties: {
            asin: { type: "string" },
            intersections: { type: "integer" },
            avg_position: { type: "number" },
            ranked_keywords: { type: "integer" },
            search_volume: { type: "integer" },
          },
          required: ["asin"],
        },
      },
    },
    required: ["asin", "competitors"],
  },
  examples: [{ input: { asin: "B073JYC4XM", country: "US", limit: 10 } }],
};
