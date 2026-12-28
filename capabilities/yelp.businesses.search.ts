import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const yelpBusinessesSearch: CapabilityDefinition = {
  name: "yelp.businesses.search",
  meta: {
    title: "Search Yelp businesses",
    topics: ["web", "ecommerce"],
    subject: "yelp",
    summary:
      "Search local businesses on Yelp with rating, review count, price tier, categories, address, and coordinates.",
    description:
      "Searches Yelp local business listings matching `query` near `location` (for example `New York, NY` or `San Francisco, CA`). Returns `businesses` with place ID, name, Yelp URL, rating, review count, price tier, categories, address, neighborhood, open state, and coordinates.",
  },
  examples: [
    { input: { query: "Coffee", location: "New York, NY" } },
    {
      input: {
        query: "ramen",
        location: "San Francisco, CA",
        sort: "rating",
      },
    },
  ],
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      location: {
        type: "string",
        minLength: 1,
        description: "City, address, or ZIP code (e.g. `New York, NY`).",
      },
      sort: {
        type: "string",
        enum: ["recommended", "rating", "review_count"],
      },
      start: { type: "integer", minimum: 0 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query", "location"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      businesses: {
        type: "array",
        items: {
          type: "object",
          properties: {
            place_id: { type: "string", minLength: 1 },
            title: { type: "string", minLength: 1 },
            url: { type: "string", minLength: 1 },
            rating: { type: "number" },
            reviews_count: { type: "integer" },
            price_tier: { type: "string" },
            categories: { type: "array", items: { type: "string" } },
            address: { type: "string" },
            neighborhood: { type: "string" },
            open_state: { type: "string" },
            latitude: { type: "number" },
            longitude: { type: "number" },
            image_url: { type: "string" },
          },
          required: ["title", "url"],
          additionalProperties: false,
        },
      },
    },
    required: ["businesses"],
    additionalProperties: false,
  },
};
