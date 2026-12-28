import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists a website's top-ranking search keywords has in common: domain,
// optional country/language/limit in, and keywords with rank, search volume, CPC, ETV and landing URL.
export const seoDomainKeywords: CapabilityDefinition = {
  name: "seo.domain.keywords",
  meta: {
    title: "List a website's ranked keywords",
    topics: ["seo", "analytics"],
    subject: "seo",
    summary:
      "Fetch Google keywords a domain ranks for with positions, monthly search volumes, CPC and landing URLs.",
    description:
      "Asks the providers that serve it, one after another, for Google organic keywords that `domain` ranks for in `country` (defaults to `US`) and `language` (defaults to `en`), up to `limit` keywords (20 unless another is given). Returns `keywords`, each with `keyword`, and where available `position`, `search_volume`, `cpc`, `traffic` (estimated monthly visits) and `url`.",
    notes: [
      "Useful for reverse-engineering what queries drive organic acquisition to a competitor's pages.",
    ],
  },
  input: {
    type: "object",
    properties: {
      domain: { type: "string", minLength: 3 },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      language: { type: "string", minLength: 2, maxLength: 5 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["domain"],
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
            position: { type: "integer" },
            search_volume: { type: "integer" },
            cpc: { type: "number" },
            traffic: { type: "number" },
            url: { type: "string" },
          },
          required: ["keyword"],
        },
      },
    },
    required: ["keywords"],
  },
  examples: [{ input: { domain: "dataforseo.com", limit: 10 } }],
};
