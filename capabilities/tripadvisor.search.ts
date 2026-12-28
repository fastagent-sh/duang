import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const tripadvisorSearch: CapabilityDefinition = {
  name: "tripadvisor.search",
  meta: {
    title: "Search Tripadvisor places",
    topics: ["web", "ecommerce"],
    subject: "tripadvisor",
    summary:
      "Search Tripadvisor hotels, restaurants, attractions, and destinations with ratings, review counts, and locations.",
    description:
      "Searches Tripadvisor listings matching `query`, optionally narrowed by `place_type`. Returns `places` with place ID, title, category type, Tripadvisor URL, rating, review count, location, and description.",
  },
  examples: [
    { input: { query: "coffee" } },
    { input: { query: "Kyoto boutique hotel", place_type: "hotels" } },
  ],
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      place_type: {
        type: "string",
        enum: [
          "all",
          "hotels",
          "restaurants",
          "things_to_do",
          "vacation_rentals",
          "destinations",
        ],
      },
      limit: { type: "integer", minimum: 1, maximum: 50 },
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
            place_id: { type: "string", minLength: 1 },
            title: { type: "string", minLength: 1 },
            place_type: { type: "string" },
            url: { type: "string", minLength: 1 },
            rating: { type: "number" },
            reviews_count: { type: "integer" },
            location: { type: "string" },
            description: { type: "string" },
            image_url: { type: "string" },
          },
          required: ["title", "url"],
          additionalProperties: false,
        },
      },
    },
    required: ["places"],
    additionalProperties: false,
  },
};
