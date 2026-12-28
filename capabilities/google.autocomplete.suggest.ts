import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider of Google's autocomplete has in common: the start of a query, optionally the
// country and the language it is typed in, and the completions Google offers, in its order. A
// relevance score or a type of suggestion is given by some and not by others, so it is not here.
export const googleAutocompleteSuggest: CapabilityDefinition = {
  name: "google.autocomplete.suggest",
  meta: {
    title: "Get Google's query suggestions",
    topics: ["seo"],
    subject: "google-search",
    summary: "The completions Google suggests for the start of a search query.",
    description:
      "Asks the providers that serve it, one after another, for the completions that Google's search box offers for `query`, in the order Google gives them. Returns `suggestions`, each a query as a person would type it. `country` and `language` are two-letter codes (`de`, `fr`). A query with no suggestions is not an error: the call ends with no result. It is a way to find what people ask around a topic.",
    notes: [
      "Suggestions change by the day and by place, so two providers will not return the same list.",
      "A provider takes a credit or its price for every request, including one that finds nothing.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      country: { type: "string", minLength: 2, maxLength: 2 },
      language: { type: "string", minLength: 2, maxLength: 2 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      suggestions: { type: "array", items: { type: "string" } },
    },
    required: ["suggestions"],
  },
  examples: [
    { input: { query: "how to brew" } },
    { input: { query: "kaffee", country: "de", language: "de" } },
  ],
};
