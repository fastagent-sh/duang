import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists a Threads account's recent posts has in common: handle and
// optional limit in, and posts with id, url, author, text, likes, replies and timestamp out.
export const threadsUserPosts: CapabilityDefinition = {
  name: "threads.user.posts",
  meta: {
    title: "List a Threads user's posts",
    topics: ["social"],
    subject: "threads",
    summary:
      "Fetch recent public Threads posts from an account with text, URLs, likes, replies and timestamps.",
    description:
      "Asks the providers that serve it, one after another, for recent public Threads posts published by `username` (with or without leading `@`), up to `limit` posts (20 unless another is given). Returns `posts`, each with `id`, and where available `url`, `author`, `text`, `likes`, `replies` and `created_at`. An unknown or private account ends with no result.",
    notes: ["Leading `@` is stripped automatically if provided."],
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
            url: { type: "string" },
            author: { type: "string" },
            text: { type: "string" },
            likes: { type: "integer" },
            replies: { type: "integer" },
            created_at: { type: "string" },
          },
          required: ["id"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [{ input: { username: "instagram", limit: 10 } }],
};
