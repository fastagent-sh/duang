import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Douyin videos has in common: a keyword query and optional
// limit, returning matching videos with id, description, author, url, publish time and engagement.
export const douyinVideosSearch: CapabilityDefinition = {
  name: "douyin.videos.search",
  meta: {
    title: "Search Douyin videos",
    topics: ["social"],
    subject: "douyin",
    summary:
      "Search public Douyin short videos by keyword, with creator and engagement counts.",
    description:
      "Asks the providers that serve it, one after another, for public Douyin videos matching `query`, up to `limit` results (20 unless another is given). Returns `videos`, each with `id`, and where available `description`, `author`, `url`, `created_at`, `likes`, `comments`, `collects` and `shares`. A query that finds nothing ends with no result.",
    notes: [
      "Douyin rankings vary by freshness and relevance across providers.",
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
            description: { type: "string" },
            author: { type: "string" },
            url: { type: "string" },
            created_at: { type: "string" },
            likes: { type: "integer" },
            comments: { type: "integer" },
            collects: { type: "integer" },
            shares: { type: "integer" },
          },
          required: ["id"],
        },
      },
    },
    required: ["videos"],
  },
  examples: [
    { input: { query: "咖啡" } },
    { input: { query: "人工智能", limit: 5 } },
  ],
};
