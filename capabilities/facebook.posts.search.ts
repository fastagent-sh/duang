import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches public Facebook posts by keyword has in common: query and
// optional limit in, and matching posts with id, url, author, text, engagement and timestamp out.
export const facebookPostsSearch: CapabilityDefinition = {
  name: "facebook.posts.search",
  meta: {
    title: "Search public Facebook posts",
    topics: ["social"],
    subject: "facebook",
    summary:
      "Search public Facebook posts by keyword with author, text, reactions, comments and URLs.",
    description:
      "Asks the providers that serve it, one after another, for public Facebook posts matching `query`, up to `limit` posts (20 unless another is given). Returns `posts`, each with `id`, and where available `url`, `author`, `text`, `reactions`, `comments`, `shares` and `created_at`. A query with no matching posts ends with no result.",
    notes: ["Returns public Facebook posts visible without login."],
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
            reactions: { type: "integer" },
            comments: { type: "integer" },
            shares: { type: "integer" },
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
    { input: { query: "home espresso", limit: 10 } },
  ],
};
