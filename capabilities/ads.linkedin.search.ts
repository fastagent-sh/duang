import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches LinkedIn's Ad Library has in common: a company or keyword query
// in, and matching ads with id, advertiser, copy, ad_type, url and image out.
export const adsLinkedinSearch: CapabilityDefinition = {
  name: "ads.linkedin.search",
  meta: {
    title: "Search LinkedIn Ad Library",
    topics: ["ads", "gtm"],
    subject: "linkedin-ads",
    summary:
      "Search public B2B ads in LinkedIn's Ad Library by company or keyword with ad copy and format.",
    description:
      "Asks the providers that serve it, one after another, for public ads in LinkedIn's Ad Library matching `company` or `keyword` (at least one required), up to `limit` ads (20 unless another is given). Returns `ads`, each with `id`, and where available `advertiser`, `headline`, `body`, `ad_type`, `url` and `image_url`. A search with no ads ends with no result.",
    notes: [
      "Covers public B2B ad creatives disclosed in LinkedIn's Ad Library.",
    ],
  },
  input: {
    type: "object",
    properties: {
      company: { type: "string", minLength: 1 },
      keyword: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    anyOf: [{ required: ["company"] }, { required: ["keyword"] }],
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
            headline: { type: "string" },
            body: { type: "string" },
            ad_type: { type: "string" },
            url: { type: "string" },
            image_url: { type: "string" },
          },
          required: ["id"],
        },
      },
    },
    required: ["ads"],
  },
  examples: [
    { input: { company: "Stripe" } },
    { input: { keyword: "AI agents", limit: 10 } },
  ],
};
