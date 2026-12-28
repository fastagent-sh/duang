import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Apple App Store listings has in common: query and optional
// limit in, and matching iOS apps with id, title, developer, rating, ratings_count, url and icon.
export const appsIosSearch: CapabilityDefinition = {
  name: "apps.ios.search",
  meta: {
    title: "Search Apple App Store apps",
    topics: ["analytics", "ecommerce"],
    subject: "app-store",
    summary:
      "Search iOS apps on the Apple App Store with titles, developers, star ratings, vote counts and URLs.",
    description:
      "Asks the providers that serve it, one after another, for Apple App Store listings matching `query`, up to `limit` apps (10 unless another is given). Returns `apps`, each with `app_id`, `title`, `url`, and where available `developer`, `rating`, `ratings_count`, `description` and `icon_url`. A query with no apps ends with no result.",
    notes: [
      "Pair with `apps.android.search` for cross-platform mobile market research.",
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
      apps: {
        type: "array",
        items: {
          type: "object",
          properties: {
            app_id: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
            developer: { type: "string" },
            rating: { type: "number" },
            ratings_count: { type: "integer" },
            description: { type: "string" },
            icon_url: { type: "string" },
          },
          required: ["app_id", "title", "url"],
        },
      },
    },
    required: ["apps"],
  },
  examples: [{ input: { query: "notion", limit: 10 } }],
};
