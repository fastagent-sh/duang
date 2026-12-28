import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const trustpilotReviewsList: CapabilityDefinition = {
  name: "trustpilot.reviews.list",
  meta: {
    title: "List Trustpilot customer reviews for a domain",
    topics: ["web", "gtm"],
    subject: "trustpilot",
    summary:
      "Fetch customer reviews, star ratings, verification flags, and author details for a company domain on Trustpilot.",
    description:
      "Retrieves Trustpilot reviews for a business identified by `domain` (e.g. `shopify.com`), sorted by `sort_by` (`recency` or `relevance`) up to `limit` reviews (defaults to 20, max 200). Returns business summary (`title`, `domain`, `rating`, `reviews_count`) alongside normalized `reviews`.",
  },
  input: {
    type: "object",
    properties: {
      domain: { type: "string", minLength: 3 },
      sort_by: { type: "string", enum: ["recency", "relevance"] },
      limit: { type: "integer", minimum: 1, maximum: 200 },
    },
    required: ["domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      domain: { type: "string" },
      title: { type: "string" },
      rating: { type: "number" },
      reviews_count: { type: "integer" },
      reviews: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            text: { type: "string" },
            rating: { type: "number" },
            verified: { type: "boolean" },
            language: { type: "string" },
            published_at: { type: "string" },
            url: { type: "string" },
            author: { type: "string" },
            author_location: { type: "string" },
          },
          required: ["rating"],
        },
      },
    },
    required: ["domain", "reviews"],
  },
  examples: [
    { input: { domain: "shopify.com", sort_by: "recency", limit: 20 } },
  ],
};
