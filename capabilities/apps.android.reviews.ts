import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const appsAndroidReviews: CapabilityDefinition = {
  name: "apps.android.reviews",
  meta: {
    title: "List Google Play Store reviews",
    topics: ["ecommerce"],
    subject: "google-play",
    summary:
      "List user reviews, star ratings, and helpful vote counts for an Android Google Play app.",
    description:
      "List user reviews, star ratings, and helpful vote counts for an Android Google Play app.",
  },
  examples: [{ input: { app_id: "notion.id", limit: 10 } }],
  input: {
    type: "object",
    properties: {
      app_id: {
        type: "string",
        minLength: 1,
        description: "Android package name (e.g. notion.id).",
      },
      country: {
        type: "string",
        minLength: 2,
        maxLength: 2,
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
            author: { type: "string" },
            text: { type: "string", minLength: 1 },
            rating: { type: "number" },
            likes: { type: "integer" },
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
