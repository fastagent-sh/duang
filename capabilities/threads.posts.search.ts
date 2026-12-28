import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches public Threads posts by keyword has in common: query and
// optional limit in, and matching posts with id, url, author, text, likes, replies and timestamp.
export const threadsPostsSearch: CapabilityDefinition = {
  name: "threads.posts.search",
  meta: {
    title: "Search Threads posts",
    topics: ["social"],
    subject: "threads",
    summary:
      "Search public Threads posts by keyword with author, text, likes, replies and post URLs.",
    description:
      "Asks the providers that serve it, one after another, for public Threads posts matching `query`, up to `limit` posts (20 unless another is given). Returns `posts`, each with `id`, and where available `url`, `author`, `text`, `likes`, `replies` and `created_at`. A query with no matching posts ends with no result.",
    notes: ["Covers public conversations across Meta's Threads network."],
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
  examples: [
    { input: { query: "coffee" } },
    { input: { query: "AI agents", limit: 10 } },
  ],
};
