import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const appsIosReviews: CapabilityDefinition = {
  name: "apps.ios.reviews",
  meta: {
    title: "List Apple App Store reviews",
    topics: ["ecommerce"],
    subject: "app-store",
    summary:
      "List user reviews, star ratings, and app versions for an iOS App Store app.",
    description:
      "List user reviews, star ratings, and app versions for an iOS App Store app.",
  },
  examples: [{ input: { app_id: "1232780281", country: "US", limit: 10 } }],
  input: {
    type: "object",
    properties: {
      app_id: {
        type: "string",
        minLength: 1,
        description: "Numeric Apple App Store ID (e.g. 1232780281).",
      },
      country: {
        type: "string",
        minLength: 2,
        maxLength: 2,
        description: "Two-letter store country code (default US).",
      },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["app_id"],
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
            title: { type: "string" },
            text: { type: "string", minLength: 1 },
            rating: { type: "number" },
            author: { type: "string" },
            version: { type: "string" },
            date_text: { type: "string" },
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
