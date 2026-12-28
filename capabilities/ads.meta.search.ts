import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Meta (Facebook/Instagram) Ad Library has in common: a keyword
// or brand query in, and active/historical ads with advertiser, copy, landing URL, CTA, platforms.
export const adsMetaSearch: CapabilityDefinition = {
  name: "ads.meta.search",
  meta: {
    title: "Search Meta Ad Library",
    topics: ["ads", "gtm"],
    subject: "meta-ads",
    summary:
      "Search public Facebook and Instagram ads by brand or keyword with ad copy, CTA and landing URLs.",
    description:
      "Asks the providers that serve it, one after another, for ads in Meta's public Ad Library matching `query`, up to `limit` ads (20 unless another is given). Returns `ads`, each with `id`, and where available `advertiser`, `active`, `body`, `cta`, `landing_url`, `platforms`, `started_at` and `ended_at`. A query with no ads ends with no result.",
    notes: [
      "Covers public ad creatives across Facebook, Instagram, Messenger and Audience Network.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 20 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      ads: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            advertiser: { type: "string" },
            active: { type: "boolean" },
            body: { type: "string" },
            cta: { type: "string" },
            landing_url: { type: "string" },
            platforms: { type: "array", items: { type: "string" } },
            started_at: { type: "string" },
            ended_at: { type: "string" },
          },
          required: ["id"],
        },
      },
    },
    required: ["ads"],
  },
  examples: [
    { input: { query: "coffee" } },
    { input: { query: "Notion", limit: 5 } },
  ],
};
