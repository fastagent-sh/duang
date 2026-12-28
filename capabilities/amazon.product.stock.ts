import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonProductStock: CapabilityDefinition = {
  name: "amazon.product.stock",
  meta: {
    title: "Estimate Amazon product stock level",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Check live in-stock status and estimated inventory quantity for an Amazon ASIN.",
    description:
      "Returns live inventory estimates (`in_stock`, `stock_level`, `availability_message`) for Amazon product `asin` in two-letter `country` (`US` by default).",
  },
  input: {
    type: "object",
    properties: {
      asin: { type: "string", pattern: "^[A-Z0-9]{10}$" },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
    },
    required: ["asin"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      asin: { type: "string" },
      in_stock: { type: "boolean" },
      stock_level: { type: "integer" },
      availability_message: { type: "string" },
    },
    required: ["asin"],
  },
  examples: [{ input: { asin: "B073JYC4XM", country: "US" } }],
};
