import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const amazonProductGtin: CapabilityDefinition = {
  name: "amazon.product.gtin",
  meta: {
    title: "Convert an Amazon ASIN to GTIN/UPC/EAN",
    topics: ["ecommerce"],
    subject: "amazon",
    summary:
      "Look up the GTIN, UPC, EAN or ISBN barcode identifier corresponding to an Amazon ASIN.",
    description:
      "Converts Amazon product `asin` in two-letter `country` (`US` by default) to its `gtin` barcode identifier (UPC/EAN/ISBN). Returns no result when no GTIN is linked to the ASIN.",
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
      gtin: { type: "string" },
    },
    required: ["asin", "gtin"],
  },
  examples: [{ input: { asin: "B073JYC4XM", country: "US" } }],
};
