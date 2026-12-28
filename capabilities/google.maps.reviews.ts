import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const googleMapsReviews: CapabilityDefinition = {
  name: "google.maps.reviews",
  meta: {
    title: "List Google Maps place reviews",
    topics: ["web", "seo"],
    subject: "google-maps",
    summary:
      "List customer reviews, star ratings, and recurring review topics for a Google Maps business.",
    description:
      "List customer reviews, star ratings, and recurring review topics for a Google Maps business.",
  },
  examples: [
    { input: { place_id: "0x88dd39e0efed696d:0xcdbff3b1de2f3e36", limit: 10 } },
  ],
  input: {
    type: "object",
    properties: {
      place_id: {
        type: "string",
        minLength: 1,
        description:
          "Google Maps data_id (e.g. 0x88dd39e0efed696d:0xcdbff3b1de2f3e36) or place_id.",
      },
      language: { type: "string", minLength: 2, maxLength: 5 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["place_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      place_title: { type: "string" },
      place_rating: { type: "number" },
      reviews_count: { type: "integer" },
      reviews: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", minLength: 1 },
            author: { type: "string" },
            rating: { type: "number" },
            text: { type: "string" },
            likes: { type: "integer" },
            published_at: { type: "string" },
          },
          required: ["id"],
          additionalProperties: false,
        },
      },
    },
    required: ["reviews"],
    additionalProperties: false,
  },
};
