import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonCategoryProducts: CapabilityDefinition = {
  name: "amazon.category.products",
  meta: {
    title: "List Amazon products in a category node",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Browse Amazon products by numeric browse-node category ID with ASIN, price, rating, review count and badges.",
    description:
      "Fetches Amazon product listings inside browse-node `category_id` (such as `172282` for US Electronics) in two-letter `country` (`US` by default), up to `limit` products (20 unless another is given). Returns `products`, each with `asin`, `title`, `url`, and where available `price`, `currency`, `rating`, `ratings_count`, `is_best_seller` and `image_url`.",
  },
  input: {
    type: "object",
    properties: {
      category_id: { type: "string", minLength: 1 },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["category_id"],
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
            asin: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
            price: { type: "number" },
            currency: { type: "string" },
            rating: { type: "number" },
            ratings_count: { type: "integer" },
            is_best_seller: { type: "boolean" },
            image_url: { type: "string" },
          },
          required: ["asin", "title", "url"],
        },
      },
    },
    required: ["products"],
  },
  examples: [{ input: { category_id: "172282", country: "US", limit: 10 } }],
};
