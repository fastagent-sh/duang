import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Pinterest pins by keyword has in common: query and optional
// limit in, and matching pins with id, url, title, description, pinner, destination link and image.
export const pinterestPinsSearch: CapabilityDefinition = {
  name: "pinterest.pins.search",
  meta: {
    title: "Search Pinterest pins",
    topics: ["social", "ecommerce"],
    subject: "pinterest",
    summary:
      "Search public Pinterest pins by keyword with titles, descriptions, destination URLs and images.",
    description:
      "Asks the providers that serve it, one after another, for public Pinterest pins matching `query`, up to `limit` pins (20 unless another is given). Returns `pins`, each with `id`, `url`, and where available `title`, `description`, `pinner`, `link`, `domain`, `image_url` and `created_at`. A query with no matching pins ends with no result.",
    notes: [
      "Helpful for visual trend research, interior/fashion inspiration and product discovery.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      pins: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            url: { type: "string" },
            title: { type: "string" },
            description: { type: "string" },
            pinner: { type: "string" },
            link: { type: "string" },
            domain: { type: "string" },
            image_url: { type: "string" },
            created_at: { type: "string" },
          },
          required: ["id", "url"],
        },
      },
    },
    required: ["pins"],
  },
  examples: [
    { input: { query: "minimalist desk" } },
    { input: { query: "home espresso bar", limit: 10 } },
  ],
};
