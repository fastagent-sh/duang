import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const tiktokShopReviews: CapabilityDefinition = {
  name: "tiktok.shop.reviews",
  meta: {
    title: "List TikTok Shop product reviews",
    topics: ["ecommerce", "social"],
    subject: "tiktok-shop",
    summary:
      "List verified buyer reviews, star ratings, and SKU feedback for a TikTok Shop product.",
    description:
      "List verified buyer reviews, star ratings, and SKU feedback for a TikTok Shop product.",
  },
  examples: [
    { input: { product_id: "1732791885503304376", region: "US", limit: 10 } },
  ],
  input: {
    type: "object",
    properties: {
      product_id: {
        type: "string",
        minLength: 1,
        description: "TikTok Shop product ID.",
      },
      region: {
        type: "string",
        minLength: 2,
        maxLength: 2,
        description: "Two-letter region code (default US).",
      },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["product_id"],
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
            id: { type: "string", minLength: 1 },
            author: { type: "string" },
            text: { type: "string", minLength: 1 },
            rating: { type: "number" },
            verified_purchase: { type: "boolean" },
            sku: { type: "string" },
            published_at: { type: "string" },
          },
          required: ["id", "text"],
          additionalProperties: false,
        },
      },
    },
    required: ["reviews"],
    additionalProperties: false,
  },
};
