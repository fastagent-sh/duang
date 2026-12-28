import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Kuaishou short videos by keyword has in common: query and
// optional limit in, and matching videos with id, caption, author, views, likes, comments and date.
export const kuaishouVideosSearch: CapabilityDefinition = {
  name: "kuaishou.videos.search",
  meta: {
    title: "Search Kuaishou videos",
    topics: ["social"],
    subject: "kuaishou",
    summary:
      "Search public Kuaishou short videos by keyword with creators, views, likes and comments.",
    description:
      "Asks the providers that serve it, one after another, for public Kuaishou short videos matching `query`, up to `limit` videos (20 unless another is given). Returns `videos`, each with `id`, and where available `caption`, `author`, `views`, `likes`, `comments` and `created_at`. A query with no videos ends with no result.",
    notes: ["Covers public short-video feeds on Kuaishou."],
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
      videos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            caption: { type: "string" },
            author: { type: "string" },
            views: { type: "integer" },
            likes: { type: "integer" },
            comments: { type: "integer" },
            created_at: { type: "string" },
          },
          required: ["id"],
        },
      },
    },
    required: ["videos"],
  },
  examples: [{ input: { query: "咖啡", limit: 10 } }],
};
