import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches TikTok videos by keyword has in common: a query and a list of
// videos with their id, description, author, URL, publish time and engagement counts.
export const tiktokVideosSearch: CapabilityDefinition = {
  name: "tiktok.videos.search",
  meta: {
    title: "Search TikTok videos",
    topics: ["social"],
    subject: "tiktok",
    summary: "Search public TikTok videos by keyword, with engagement counts.",
    description:
      "Asks the providers that serve it, one after another, for public TikTok videos matching `query`, up to `limit` of them (20 unless another is given). Returns `videos`, each with `id` and, where the provider says them, `url`, `description`, `author`, `created_at`, `views`, `likes`, `comments` and `shares`. A query that finds nothing ends with no result.",
    notes: [
      "TikTok ranks results by region and relevance, so two providers may return different ordering.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 20 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      videos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            url: { type: "string" },
            description: { type: "string" },
            author: { type: "string" },
            created_at: { type: "string" },
            views: { type: "integer" },
            likes: { type: "integer" },
            comments: { type: "integer" },
            shares: { type: "integer" },
          },
          required: ["id"],
        },
      },
    },
    required: ["videos"],
  },
  examples: [
    { input: { query: "coffee" } },
    { input: { query: "mechanical keyboard", limit: 5 } },
  ],
};
