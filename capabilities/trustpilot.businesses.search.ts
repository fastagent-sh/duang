import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const trustpilotBusinessesSearch: CapabilityDefinition = {
  name: "trustpilot.businesses.search",
  meta: {
    title: "Search Trustpilot business profiles",
    topics: ["web", "gtm"],
    subject: "trustpilot",
    summary:
      "Search businesses listed on Trustpilot by keyword with domain, TrustScore rating, and total review count.",
    description:
      "Searches Trustpilot business profiles matching `query` (company name or category) up to `limit` results (defaults to 10, max 140). Returns `businesses` with `title`, `domain`, `url`, `rating` (out of 5), and `reviews_count`. Pass the returned `domain` to `trustpilot.reviews.list` to fetch individual customer reviews.",
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 140 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      businesses: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            domain: { type: "string" },
            url: { type: "string" },
            rating: { type: "number" },
            reviews_count: { type: "integer" },
          },
          required: ["title", "domain"],
        },
      },
    },
    required: ["businesses"],
  },
  examples: [
    { input: { query: "shopify", limit: 10 } },
    { input: { query: "cloud hosting", limit: 20 } },
  ],
};
