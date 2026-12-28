import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider of Google Maps results has in common: a query, optionally the country, the
// language and a point to search around, and the places in the order Google ranked them. What a
// place carries beyond that (its phone, website, hours, coordinates, how many reviews) is named and
// shaped differently from one provider to the next, so it is not here; a caller who wants it asks
// for the provider's own answer.
export const googleSerpMaps: CapabilityDefinition = {
  name: "google.serp.maps",
  meta: {
    title: "Get Google Maps places",
    topics: ["seo", "gtm"],
    subject: "google-maps",
    summary: "The places Google Maps shows for a search query.",
    description:
      "Asks the providers that serve it, one after another, for the places on Google Maps that match a query. Returns the places: position, title, address and rating of each, in ranked order. `country` and `language` are two-letter codes (`de`, `fr`). `ll` is a point to search around: `@` then latitude, longitude and a zoom, such as `@40.7455096,-74.0083012,14z`; without it Google chooses the area from the query or the country. A query with no places is not an error: the call ends with no result.",
    notes: [
      "A provider takes a credit or its price for every search, including one that finds nothing.",
      "Places change and are ranked by where and for whom the search is made, so two providers will not return the same list.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      country: { type: "string", minLength: 2, maxLength: 2 },
      language: { type: "string", minLength: 2, maxLength: 2 },
      ll: { type: "string", pattern: "^@-?[0-9.]+,-?[0-9.]+,[0-9.]+[zm]$" },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      places: {
        type: "array",
        items: {
          type: "object",
          properties: {
            position: { type: "integer" },
            title: { type: "string" },
            address: { type: "string" },
            rating: { type: "number" },
          },
          required: ["title"],
        },
      },
    },
    required: ["places"],
  },
  examples: [
    { input: { query: "coffee" } },
    {
      input: {
        query: "coffee",
        country: "us",
        language: "en",
        ll: "@40.7455096,-74.0083012,14z",
      },
    },
  ],
};
