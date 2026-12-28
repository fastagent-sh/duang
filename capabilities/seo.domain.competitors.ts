import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that finds a website's organic search competitors has in common: domain,
// optional country/language/limit in, and competing domains with keyword overlap and estimated
// traffic out.
export const seoDomainCompetitors: CapabilityDefinition = {
  name: "seo.domain.competitors",
  meta: {
    title: "Find a website's SEO competitors",
    topics: ["seo", "analytics"],
    subject: "seo",
    summary:
      "Discover competing domains that rank for overlapping Google search keywords, with traffic estimates.",
    description:
      "Asks the providers that serve it, one after another, for domains competing with `domain` in Google organic search in `country` (defaults to `US`) and `language` (defaults to `en`), up to `limit` domains (10 unless another is given). Excludes major global platforms (such as Wikipedia, YouTube, Reddit, Google, Facebook, LinkedIn) and the target domain itself by default (`exclude_top_domains: true`); pass `exclude_top_domains: false` to include top global sites. Returns `competitors`, each with `domain`, and where available `intersections` (overlapping keywords), `avg_position`, `organic_traffic` and `organic_keywords`.",
    notes: [
      "Pair with `seo.domain.traffic` and `seo.domain.keywords` to audit a competitor's acquisition channels.",
    ],
  },
  input: {
    type: "object",
    properties: {
      domain: { type: "string", minLength: 3 },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      language: { type: "string", minLength: 2, maxLength: 5 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
      exclude_top_domains: { type: "boolean" },
    },
    required: ["domain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      competitors: {
        type: "array",
        items: {
          type: "object",
          properties: {
            domain: { type: "string" },
            intersections: { type: "integer" },
            avg_position: { type: "number" },
            organic_traffic: { type: "number" },
            organic_keywords: { type: "integer" },
          },
          required: ["domain"],
        },
      },
    },
    required: ["competitors"],
  },
  examples: [{ input: { domain: "stripe.com", limit: 10 } }],
};
