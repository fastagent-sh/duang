import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists trending Douyin videos has in common: optional keyword/limit, and
// currently trending videos with id, title, author, views, likes, comments and shares.
export const douyinTrendingList: CapabilityDefinition = {
  name: "douyin.trending.list",
  meta: {
    title: "List trending Douyin videos",
    topics: ["social"],
    subject: "douyin",
    summary:
      "Get currently trending Douyin videos with views, likes, comments and creators.",
    description:
      "Asks the providers that serve it, one after another, for currently trending videos on Douyin, optionally filtered by `keyword`, up to `limit` items (20 unless another is given). Returns `videos`, each with `id`, `title`, and where available `author`, `views`, `likes`, `comments`, `shares` and `created_at`.",
    notes: ["Trending lists update frequently throughout the day."],
  },
  input: {
    type: "object",
    properties: {
      keyword: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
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
            title: { type: "string" },
            author: { type: "string" },
            views: { type: "integer" },
            likes: { type: "integer" },
            comments: { type: "integer" },
            shares: { type: "integer" },
            created_at: { type: "string" },
          },
          required: ["id", "title"],
        },
      },
    },
    required: ["videos"],
  },
  examples: [{ input: {} }, { input: { limit: 10 } }],
};
