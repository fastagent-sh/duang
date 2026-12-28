import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that fetches a single Amazon product by ASIN has in common: asin and optional
// country in, and title, url, brand, price, currency, rating, ratings_count and image out.
export const amazonProductGet: CapabilityDefinition = {
  name: "amazon.product.get",
  meta: {
    title: "Get an Amazon product's details",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Fetch an Amazon product's title, brand, price, star rating, review count and URL by ASIN.",
    description:
      "Asks the providers that serve it, one after another, for details of the Amazon product with `asin` (10-character Amazon Standard Identification Number) in two-letter `country` (`US` by default). Returns `asin`, `title`, `url`, and where available `brand`, `price`, `currency`, `rating`, `ratings_count` and `image_url`. An unknown ASIN ends with no result.",
    notes: [
      "Pair with `amazon.product.reviews` to analyze customer sentiment on the product.",
    ],
  },
  input: {
    type: "object",
    properties: {
      asin: { type: "string", pattern: "^[A-Z0-9]{10}$" },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
    },
    required: ["asin"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      asin: { type: "string" },
      title: { type: "string" },
      url: { type: "string" },
      brand: { type: "string" },
      price: { type: "number" },
      currency: { type: "string" },
      rating: { type: "number" },
      ratings_count: { type: "integer" },
      image_url: { type: "string" },
    },
    required: ["asin", "title", "url"],
  },
  examples: [{ input: { asin: "B0BSHF7WHW", country: "US" } }],
};
