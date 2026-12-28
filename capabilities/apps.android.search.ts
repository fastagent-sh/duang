import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Google Play Store listings has in common: query and optional
// limit in, and matching Android apps with app_id, title, developer, rating, installs, url and icon.
export const appsAndroidSearch: CapabilityDefinition = {
  name: "apps.android.search",
  meta: {
    title: "Search Google Play Store apps",
    topics: ["analytics", "ecommerce"],
    subject: "google-play",
    summary:
      "Search Android apps on Google Play with titles, developers, ratings, install tiers and URLs.",
    description:
      "Asks the providers that serve it, one after another, for Google Play Store listings matching `query`, up to `limit` apps (10 unless another is given). Returns `apps`, each with `app_id`, `title`, `url`, and where available `developer`, `rating`, `ratings_count`, `installs`, `description` and `icon_url`. A query with no apps ends with no result.",
    notes: [
      "Pair with `apps.ios.search` for cross-platform mobile app intelligence.",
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
            installs: { type: "string" },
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
