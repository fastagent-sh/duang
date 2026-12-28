import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonProductSales: CapabilityDefinition = {
  name: "amazon.product.sales",
  meta: {
    title: "Estimate Amazon product unit sales",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Fetch estimated weekly, monthly and annual unit sales for an Amazon ASIN.",
    description:
      "Estimates unit sales velocity (`weekly_units`, `monthly_units`, `annual_units`) for Amazon product `asin` in two-letter `country` (`US` by default).",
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
      weekly_units: { type: "integer" },
      monthly_units: { type: "integer" },
      annual_units: { type: "integer" },
    },
    required: ["asin"],
  },
  examples: [{ input: { asin: "B073JYC4XM", country: "US" } }],
};
