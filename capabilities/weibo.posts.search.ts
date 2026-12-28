import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches public Weibo posts by keyword has in common: query and optional
// limit in, and matching posts with id, text, author, likes, comments, reposts and timestamp out.
export const weiboPostsSearch: CapabilityDefinition = {
  name: "weibo.posts.search",
  meta: {
    title: "Search Weibo posts",
    topics: ["social"],
    subject: "weibo",
    summary:
      "Search public Weibo posts by keyword with author, text, likes, comments and repost counts.",
    description:
      "Asks the providers that serve it, one after another, for public Weibo posts matching `query`, up to `limit` posts (20 unless another is given). Returns `posts`, each with `id`, `text`, and where available `author`, `url`, `likes`, `comments`, `reposts` and `created_at`. A query with no matching posts ends with no result.",
    notes: [
      "Pair with `weibo.trending.list` to monitor live Weibo hot search conversations.",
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
      posts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            author: { type: "string" },
            text: { type: "string" },
            url: { type: "string" },
            likes: { type: "integer" },
            comments: { type: "integer" },
            reposts: { type: "integer" },
            created_at: { type: "string" },
          },
          required: ["id", "text"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [{ input: { query: "咖啡", limit: 10 } }],
};
