import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonKeywordsIdeas: CapabilityDefinition = {
  name: "amazon.keywords.ideas",
  meta: {
    title: "Get related Amazon keywords",
    topics: ["ecommerce", "seo"],
    subject: "amazon",
    summary:
      "Discover related Amazon shopping keywords and their monthly search volumes from a seed term.",
    description:
      "Finds related Amazon search keywords for `keyword` in two-letter `country` (`US` by default), up to `limit` items (20 unless another is given). Returns `keywords`, each with `keyword` and where available `search_volume`.",
  },
  input: {
    type: "object",
    properties: {
      keyword: { type: "string", minLength: 1 },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: ["keyword"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      keywords: {
        type: "array",
        items: {
          type: "object",
          properties: {
            keyword: { type: "string" },
            search_volume: { type: "integer" },
          },
          required: ["keyword"],
        },
      },
    },
    required: ["keywords"],
  },
  examples: [
    { input: { keyword: "wireless earbuds", country: "US", limit: 10 } },
  ],
};
