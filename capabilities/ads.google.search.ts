import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Google Ads Transparency Center for a domain has in common:
// domain and optional limit in, and active/historical creatives with advertiser, format, URL, dates.
export const adsGoogleSearch: CapabilityDefinition = {
  name: "ads.google.search",
  meta: {
    title: "Search Google Ads Transparency Center",
    topics: ["ads", "gtm"],
    subject: "google-ads",
    summary:
      "Search public Google Search, Display and YouTube ads run by a domain in Google Ads Transparency Center.",
    description:
      "Asks the providers that serve it, one after another, for public Google ads disclosed for `domain` (such as `stripe.com`), up to `limit` ads (20 unless another is given). Returns `ads`, each with `id`, and where available `advertiser`, `domain`, `format`, `url`, `image_url`, `first_shown_at` and `last_shown_at`. A domain with no disclosed ads ends with no result.",
    notes: [
      "Completes cross-channel ad creative intelligence alongside `ads.meta.search`, `ads.tiktok.search` and `ads.linkedin.search`.",
    ],
  },
  input: {
    type: "object",
    properties: {
      domain: { type: "string", minLength: 3 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["domain"],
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
            domain: { type: "string" },
            format: { type: "string" },
            url: { type: "string" },
            image_url: { type: "string" },
            first_shown_at: { type: "string" },
            last_shown_at: { type: "string" },
          },
          required: ["id"],
        },
      },
    },
    required: ["ads"],
  },
  examples: [{ input: { domain: "stripe.com", limit: 10 } }],
};
