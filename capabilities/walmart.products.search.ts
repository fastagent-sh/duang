import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const walmartProductsSearch: CapabilityDefinition = {
  name: "walmart.products.search",
  meta: {
    title: "Search Walmart products",
    topics: ["ecommerce"],
    subject: "walmart",
    summary:
      "Search Walmart product listings with price, currency, rating, review count, seller, and stock status.",
    description:
      "Searches Walmart catalog results for `query`, optionally ordered by `sort` and paginated with `page`. Returns `products` with item ID, title, product URL, offer price, rating, reviews count, seller name, shipping flag, and stock availability.",
  },
  examples: [
    { input: { query: "ground coffee", limit: 10 } },
    { input: { query: "air fryer", sort: "best_seller", page: 1 } },
  ],
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      sort: {
        type: "string",
        enum: [
          "best_match",
          "best_seller",
          "price_low",
          "price_high",
          "rating_high",
        ],
      },
      page: { type: "integer", minimum: 1 },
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
            product_id: { type: "string", minLength: 1 },
            title: { type: "string", minLength: 1 },
            url: { type: "string", minLength: 1 },
            price: { type: "number" },
            currency: { type: "string" },
            rating: { type: "number" },
            ratings_count: { type: "integer" },
            seller_name: { type: "string" },
            out_of_stock: { type: "boolean" },
            free_shipping: { type: "boolean" },
            image_url: { type: "string" },
          },
          required: ["title", "url"],
          additionalProperties: false,
        },
      },
    },
    required: ["products"],
    additionalProperties: false,
  },
};
