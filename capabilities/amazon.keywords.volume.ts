import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonKeywordsVolume: CapabilityDefinition = {
  name: "amazon.keywords.volume",
  meta: {
    title: "Get Amazon keyword search volumes",
    topics: ["ecommerce", "seo"],
    subject: "amazon",
    summary:
      "Look up monthly Amazon search volumes for a batch of shopping keywords.",
    description:
      "Returns estimated monthly Amazon search volumes for `keywords` in two-letter `country` (`US` by default). Useful for sizing shopper demand before launching or optimizing Amazon listings.",
  },
  input: {
    type: "object",
    properties: {
      keywords: {
        type: "array",
        items: { type: "string", minLength: 1 },
        minItems: 1,
        maxItems: 100,
      },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
    },
    required: ["keywords"],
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
    {
      input: { keywords: ["wireless earbuds", "microsd card"], country: "US" },
    },
  ],
};
