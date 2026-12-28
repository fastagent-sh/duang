import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider of Google search volumes has in common: the keywords, the country and
// optionally the language, and for each keyword how many times it is searched a month. What a
// provider adds (the month-by-month volumes, the cost per click, the competition among advertisers,
// a difficulty score) is measured and scaled differently from one provider to the next, so it is
// not here; a caller who wants it asks for the provider's own answer.
export const googleKeywordsVolume: CapabilityDefinition = {
  name: "google.keywords.volume",
  meta: {
    title: "Get keyword search volume",
    topics: ["seo"],
    subject: "google-search",
    summary: "How many times each keyword is searched on Google in a month.",
    description:
      "Asks the providers that serve it, one after another, for the monthly search volume of each keyword in a country. `keywords` is up to 1000 keywords, each at most 80 characters; `country` is a two-letter code (`us`, `de`) and `language` a language code (`en`, `de`), which is up to the provider when it is not given. Returns the keywords, each with its `search_volume`: Google's average number of searches a month, as the provider has it. A keyword the provider has no volume for comes back without `search_volume`. A request in which no keyword has a volume is not an error: the call ends with no result.",
    notes: [
      "A provider takes the price of a request whatever the number of keywords, or by the keyword; what it takes is in its own answer.",
      "Volumes are estimates and are rounded, and providers get them from different sources, so two providers will not give the same number. Keywords that are close variants of one another may share one volume.",
      "The keywords may come back in another order than they were given.",
    ],
  },
  input: {
    type: "object",
    properties: {
      keywords: {
        type: "array",
        items: { type: "string", minLength: 1, maxLength: 80 },
        minItems: 1,
        maxItems: 1000,
      },
      country: { type: "string", minLength: 2, maxLength: 2 },
      language: { type: "string", minLength: 2, maxLength: 5 },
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
    {
      input: { keywords: ["coffee maker", "espresso machine"], country: "us" },
    },
    {
      input: { keywords: ["kaffeemaschine"], country: "de", language: "de" },
    },
  ],
};
