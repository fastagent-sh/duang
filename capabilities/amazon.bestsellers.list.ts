import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonBestsellersList: CapabilityDefinition = {
  name: "amazon.bestsellers.list",
  meta: {
    title: "List Amazon Best Sellers in a category",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Fetch top-ranked Amazon Best Sellers products for a category path with rank, ASIN, price, rating and URL.",
    description:
      "Asks the providers that serve it, one after another, for Amazon Best Sellers in `category` (an Amazon Best Sellers path slug such as `electronics`, `books`, `home-garden`, or `beauty`) in two-letter `country` (`US` by default), up to `limit` items (20 unless another is given). Returns `products`, each with `rank`, `asin`, `title`, `url`, and where available `price`, `currency`, `rating`, `ratings_count` and `image_url`. An unknown category ends with no result.",
  },
  input: {
    type: "object",
    properties: {
      category: { type: "string", minLength: 1 },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["category"],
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
            rank: { type: "integer" },
            asin: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
            price: { type: "number" },
            currency: { type: "string" },
            rating: { type: "number" },
            ratings_count: { type: "integer" },
            image_url: { type: "string" },
          },
          required: ["asin", "title", "url"],
        },
      },
    },
    required: ["products"],
  },
  examples: [{ input: { category: "electronics", country: "US", limit: 10 } }],
};
