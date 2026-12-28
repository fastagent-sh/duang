import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that estimates a website's organic & paid search traffic has in common:
// domain (plus optional country/language) in, and estimated monthly traffic (ETV), equivalent ad
// value, ranked keyword counts and top-10 breakdown out.
export const seoDomainTraffic: CapabilityDefinition = {
  name: "seo.domain.traffic",
  meta: {
    title: "Estimate a website's search traffic",
    topics: ["seo", "analytics"],
    subject: "seo",
    summary:
      "Estimate a domain's monthly organic and paid search traffic (ETV), equivalent ad value and ranked keyword counts.",
    description:
      "Asks the providers that serve it, one after another, for Google search traffic and ranking overview metrics for `domain` in two-letter `country` (defaults to `US`) and `language` (defaults to `en`). Returns `domain`, `organic_traffic` (estimated monthly visits / ETV), `organic_keywords`, `organic_traffic_value_usd`, `paid_traffic`, `paid_keywords`, and top-ranking position counts (`top_1`, `top_3`, `top_10`).",
    notes: [
      "Provides click-weighted organic and paid search traffic estimates for competitive benchmarking.",
    ],
  },
  input: {
    type: "object",
    properties: {
      domain: { type: "string", minLength: 3 },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      language: { type: "string", minLength: 2, maxLength: 5 },
    },
    required: ["domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      domain: { type: "string" },
      organic_traffic: { type: "number" },
      organic_keywords: { type: "integer" },
      organic_traffic_value_usd: { type: "number" },
      paid_traffic: { type: "number" },
      paid_keywords: { type: "integer" },
      top_1: { type: "integer" },
      top_3: { type: "integer" },
      top_10: { type: "integer" },
    },
    required: ["domain"],
  },
  examples: [
    { input: { domain: "dataforseo.com" } },
    { input: { domain: "stripe.com", country: "US", language: "en" } },
  ],
};
