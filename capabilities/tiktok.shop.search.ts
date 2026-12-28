import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches TikTok Shop products has in common: keyword query, optional
// region and limit in, and products with id, title, price, currency, shop, sold_count and url out.
export const tiktokShopSearch: CapabilityDefinition = {
  name: "tiktok.shop.search",
  meta: {
    title: "Search TikTok Shop products",
    topics: ["ecommerce", "social"],
    subject: "tiktok-shop",
    summary:
      "Search TikTok Shop product listings by keyword with prices, sellers, units sold and product URLs.",
    description:
      "Asks the providers that serve it, one after another, for TikTok Shop listings matching `query` in two-letter `region` (`US` by default), up to `limit` products (20 unless another is given). Returns `products`, each with `id`, `title`, and where available `url`, `price`, `currency`, `shop`, `sold_count` and `image_url`. A query with no products ends with no result.",
    notes: ["Covers social-commerce product discovery on TikTok Shop."],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      region: { type: "string", pattern: "^[A-Z]{2}$" },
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
            id: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
            price: { type: "number" },
            currency: { type: "string" },
            shop: { type: "string" },
            sold_count: { type: "integer" },
            image_url: { type: "string" },
          },
          required: ["id", "title"],
        },
      },
    },
    required: ["products"],
  },
  examples: [{ input: { query: "coffee", region: "US", limit: 10 } }],
};
