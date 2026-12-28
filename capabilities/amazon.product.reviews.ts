import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads top customer reviews for an Amazon ASIN has in common: asin,
// optional country and limit in, and reviews with id, title, text, rating, author, verified flag.
export const amazonProductReviews: CapabilityDefinition = {
  name: "amazon.product.reviews",
  meta: {
    title: "List reviews for an Amazon product",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Fetch top customer reviews for an Amazon product by ASIN with star ratings, titles and bodies.",
    description:
      "Asks the providers that serve it, one after another, for top customer reviews of Amazon product `asin` in `country` (`US` by default), up to `limit` reviews (20 unless another is given). Returns `reviews`, each with `id`, `text`, and where available `title`, `rating`, `author`, `date_text` and `verified_purchase`. A product with no reviews ends with no result.",
    notes: [
      "Useful for product-gap analysis, VOC research and competitive benchmarking.",
    ],
  },
  input: {
    type: "object",
    properties: {
      asin: { type: "string", pattern: "^[A-Z0-9]{10}$" },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["asin"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      reviews: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            text: { type: "string" },
            rating: { type: "number" },
            author: { type: "string" },
            date_text: { type: "string" },
            verified_purchase: { type: "boolean" },
          },
          required: ["id", "text"],
        },
      },
    },
    required: ["reviews"],
  },
  examples: [{ input: { asin: "B0BSHF7WHW", country: "US", limit: 10 } }],
};
