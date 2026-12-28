import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches TikTok's Commercial Content / Ad Library has in common: a
// keyword or advertiser query in, and matching ads with id, advertiser, dates and reach out.
export const adsTiktokSearch: CapabilityDefinition = {
  name: "ads.tiktok.search",
  meta: {
    title: "Search TikTok Ad Library",
    topics: ["ads", "gtm"],
    subject: "tiktok-ads",
    summary:
      "Search public TikTok ads by brand or keyword with advertiser name and active date range.",
    description:
      "Asks the providers that serve it, one after another, for public ads in TikTok's Ad Library matching `query`, up to `limit` ads (20 unless another is given). Returns `ads`, each with `id`, and where available `advertiser`, `title`, `url`, `first_shown_at`, `last_shown_at` and `estimated_audience`. A query with no ads ends with no result.",
    notes: [
      "Covers public commercial ad disclosures indexed by TikTok Ad Library.",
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
            title: { type: "string" },
            url: { type: "string" },
            first_shown_at: { type: "string" },
            last_shown_at: { type: "string" },
            estimated_audience: { type: "string" },
          },
          required: ["id"],
        },
      },
    },
    required: ["ads"],
  },
  examples: [
    { input: { query: "coffee" } },
    { input: { query: "skincare", limit: 5 } },
  ],
};
