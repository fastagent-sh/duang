import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider of keyword ideas has in common: some seed keywords, the country and
// optionally the language, a number of ideas wanted, and the ideas with how many times each is
// searched a month, in the order the provider thinks they matter. What a provider adds (the cost
// per click, the competition, a difficulty or intent score, the volumes by month) is measured and
// scaled differently from one provider to the next, so it is not here; a caller who wants it asks
// for the provider's own answer.
export const googleKeywordsIdeas: CapabilityDefinition = {
  name: "google.keywords.ideas",
  meta: {
    title: "Get keyword ideas",
    topics: ["seo"],
    subject: "google-search",
    summary:
      "Keywords related to some seed keywords, with their search volume.",
    description:
      "Asks the providers that serve it, one after another, for keywords related to the seed `keywords` in a country, until one finds some. `keywords` is up to 200 seeds; `country` is a two-letter code (`us`, `de`) and `language` a language code (`en`, `de`), which is up to the provider when it is not given. `limit` is how many ideas, 1 to 1000, and is up to the provider when it is not given. Returns the ideas, most relevant first, each with its `search_volume`: Google's average number of searches a month, as the provider has it. A seed with no ideas is not an error: the call ends with no result.",
    notes: [
      "A provider takes a base price for a request and a little for each idea; what it takes is in its own answer.",
      "What counts as related differs from one provider to the next, and so do the ideas and their order. Volumes are estimates and are rounded.",
      "An idea may be a close variant of a seed, or of another idea.",
    ],
  },
  input: {
    type: "object",
    properties: {
      keywords: {
        type: "array",
        items: { type: "string", minLength: 1 },
        minItems: 1,
        maxItems: 200,
      },
      country: { type: "string", minLength: 2, maxLength: 2 },
      language: { type: "string", minLength: 2, maxLength: 5 },
      limit: { type: "integer", minimum: 1, maximum: 1000 },
    },
    required: ["keywords", "country"],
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
            search_volume: { type: "integer" },
          },
          required: ["keyword"],
        },
      },
    },
    required: ["keywords"],
  },
  examples: [
    { input: { keywords: ["coffee maker"], country: "us", limit: 20 } },
    {
      input: {
        keywords: ["kaffeemaschine", "espressomaschine"],
        country: "de",
        language: "de",
      },
    },
  ],
};
