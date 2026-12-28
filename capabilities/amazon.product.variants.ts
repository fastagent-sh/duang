import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonProductVariants: CapabilityDefinition = {
  name: "amazon.product.variants",
  meta: {
    title: "List variants of an Amazon product",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Fetch sibling size, color or capacity variant ASINs and labels for an Amazon product.",
    description:
      "Returns the child variants for Amazon product `asin` in two-letter `country` (`US` by default), up to `limit` items (50 unless another is given). Each entry carries `asin`, `label`, `url`, and where available `price` and `currency`.",
  },
  input: {
    type: "object",
    properties: {
      asin: { type: "string", pattern: "^[A-Z0-9]{10}$" },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: ["asin"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      asin: { type: "string" },
      variants: {
        type: "array",
        items: {
          type: "object",
          properties: {
            asin: { type: "string" },
            label: { type: "string" },
            url: { type: "string" },
            price: { type: "number" },
            currency: { type: "string" },
          },
          required: ["asin", "label", "url"],
        },
      },
    },
    required: ["asin", "variants"],
  },
  examples: [{ input: { asin: "B073JYC4XM", country: "US" } }],
};
