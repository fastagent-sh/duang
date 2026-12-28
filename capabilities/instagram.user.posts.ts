import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists an Instagram account's public posts has in common: a handle and
// optional limit in, and posts with id, shortcode, url, caption, timestamp and engagement out.
export const instagramUserPosts: CapabilityDefinition = {
  name: "instagram.user.posts",
  meta: {
    title: "List an Instagram user's posts",
    topics: ["social"],
    subject: "instagram",
    summary:
      "Fetch recent public posts from an Instagram account with captions, URLs and engagement counts.",
    description:
      "Asks the providers that serve it, one after another, for recent public posts by the Instagram account `username` (with or without leading `@`), up to `limit` posts (20 unless another is given). Returns `posts`, each with `id`, and where available `shortcode`, `url`, `caption`, `author`, `created_at`, `likes`, `comments` and `views`. An unknown or private account ends with no result.",
    notes: ["Private Instagram accounts cannot be read."],
  },
  input: {
    type: "object",
    properties: {
      username: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["username"],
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
            shortcode: { type: "string" },
            url: { type: "string" },
            caption: { type: "string" },
            author: { type: "string" },
            created_at: { type: "string" },
            likes: { type: "integer" },
            comments: { type: "integer" },
            views: { type: "integer" },
          },
          required: ["id"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [
    { input: { username: "nasa" } },
    { input: { username: "nasa", limit: 5 } },
  ],
};
