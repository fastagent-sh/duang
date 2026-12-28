import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonProductsSearch: CapabilityDefinition = {
  name: "amazon.products.search",
  meta: {
    title: "Search Amazon products",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Search Amazon products by keyword with ASIN, price, rating, review count, and sales badges.",
    description:
      "Search Amazon products by keyword with ASIN, price, rating, review count, and sales badges.",
  },
  examples: [
    { input: { query: "wireless earbuds", country: "US", limit: 10 } },
  ],
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      country: {
        type: "string",
        minLength: 2,
        maxLength: 2,
        description: "Two-letter marketplace country code (default US).",
      },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      products: {
        type: "array",
        items: {
          type: "object",
          properties: {
            asin: { type: "string", minLength: 1 },
            title: { type: "string", minLength: 1 },
            url: { type: "string", minLength: 1 },
            price: { type: "number" },
            currency: { type: "string" },
            rating: { type: "number" },
            ratings_count: { type: "integer" },
            bought_past_month: { type: "string" },
            is_best_seller: { type: "boolean" },
            image_url: { type: "string" },
          },
          required: ["asin", "title", "url"],
          additionalProperties: false,
        },
      },
    },
    required: ["products"],
    additionalProperties: false,
  },
};
