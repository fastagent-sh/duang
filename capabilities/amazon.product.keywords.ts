import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonProductKeywords: CapabilityDefinition = {
  name: "amazon.product.keywords",
  meta: {
    title: "Get ranked Amazon keywords for an ASIN",
    topics: ["ecommerce", "seo"],
    subject: "amazon",
    summary:
      "Reverse-ASIN lookup returning Amazon search terms a product ranks for, with position and search volume.",
    description:
      "Returns the Amazon search keywords that product `asin` ranks for in two-letter `country` (`US` by default), up to `limit` items (20 unless another is given). Each entry carries `keyword` and where available `position` and `search_volume`.",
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
      keywords: {
        type: "array",
        items: {
          type: "object",
          properties: {
            keyword: { type: "string" },
            position: { type: "integer" },
            search_volume: { type: "integer" },
          },
          required: ["keyword"],
        },
      },
    },
    required: ["asin", "keywords"],
  },
  examples: [{ input: { asin: "B073JYC4XM", country: "US", limit: 10 } }],
};
