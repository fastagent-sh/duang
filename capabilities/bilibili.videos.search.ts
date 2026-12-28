import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Bilibili videos by keyword has in common: query and optional
// limit in, and matching videos with bvid, title, url, author, views, danmaku, likes, duration.
export const bilibiliVideosSearch: CapabilityDefinition = {
  name: "bilibili.videos.search",
  meta: {
    title: "Search Bilibili videos",
    topics: ["social"],
    subject: "bilibili",
    summary:
      "Search public Bilibili videos by keyword with BV IDs, titles, creators, views and danmaku counts.",
    description:
      "Asks the providers that serve it, one after another, for public Bilibili videos matching `query`, up to `limit` videos (20 unless another is given). Returns `videos`, each with `bvid`, `title`, `url`, and where available `author`, `views`, `danmaku`, `likes`, `duration`, `published_at` and `thumbnail_url`. A query with no videos ends with no result.",
    notes: [
      "HTML highlight tags from Bilibili search snippets are stripped automatically.",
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
      videos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            bvid: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
            author: { type: "string" },
            views: { type: "integer" },
            danmaku: { type: "integer" },
            likes: { type: "integer" },
            duration: { type: "string" },
            published_at: { type: "string" },
            thumbnail_url: { type: "string" },
          },
          required: ["bvid", "title", "url"],
        },
      },
    },
    required: ["videos"],
  },
  examples: [{ input: { query: "咖啡", limit: 10 } }],
};
