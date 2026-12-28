import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists seller offers for an Amazon ASIN has in common: asin, optional
// country and limit in, and the offers with seller name/id, price, condition, fulfillment, Buy Box
// flag and seller rating out.
export const amazonProductOffers: CapabilityDefinition = {
  name: "amazon.product.offers",
  meta: {
    title: "List seller offers for an Amazon product",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Fetch active seller offers, prices, condition, FBA/Prime status and Buy Box winner for an Amazon ASIN.",
    description:
      "Asks the providers that serve it, one after another, for active seller offers on Amazon product `asin` in two-letter `country` (`US` by default), up to `limit` offers (20 unless another is given). Returns `asin` and `offers`, each with `seller_name`, `price`, and where available `seller_id`, `currency`, `shipping_price`, `condition`, `is_fba`, `is_prime`, `is_buy_box`, `seller_rating` and `seller_ratings_count`. A product with no active offers ends with no result.",
    notes: [
      "Pair with `amazon.seller.get` using `seller_id` to inspect a seller's storefront profile.",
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
      asin: { type: "string" },
      offers: {
        type: "array",
        items: {
          type: "object",
          properties: {
            seller_name: { type: "string" },
            seller_id: { type: "string" },
            price: { type: "number" },
            currency: { type: "string" },
            shipping_price: { type: "number" },
            condition: { type: "string" },
            is_fba: { type: "boolean" },
            is_prime: { type: "boolean" },
            is_buy_box: { type: "boolean" },
            seller_rating: { type: "number" },
            seller_ratings_count: { type: "integer" },
          },
          required: ["seller_name", "price"],
        },
      },
    },
    required: ["asin", "offers"],
  },
  examples: [{ input: { asin: "B073JYC4XM", country: "US", limit: 10 } }],
};
