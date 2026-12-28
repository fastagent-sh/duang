import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads comments on a public Instagram post has in common: post URL and
// optional limit in, and comments with id, author, text, likes and timestamp out.
export const instagramPostComments: CapabilityDefinition = {
  name: "instagram.post.comments",
  meta: {
    title: "List comments on an Instagram post",
    topics: ["social"],
    subject: "instagram",
    summary:
      "Fetch public comments on an Instagram post or Reel with authors, text, likes and timestamps.",
    description:
      "Asks the providers that serve it, one after another, for public comments on the Instagram post or Reel at `url`, up to `limit` comments (20 unless another is given). Returns `comments`, each with `id`, `text`, and where available `author`, `likes`, `replies` and `created_at`. A post with no comments ends with no result.",
    notes: [
      "Returns top-level public comments in the provider's default ranking.",
    ],
  },
  input: {
    type: "object",
    properties: {
      url: { type: "string", format: "uri" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["url"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      comments: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            author: { type: "string" },
            text: { type: "string" },
            likes: { type: "integer" },
            replies: { type: "integer" },
            created_at: { type: "string" },
          },
          required: ["id", "text"],
        },
      },
    },
    required: ["comments"],
  },
  examples: [
    { input: { url: "https://www.instagram.com/p/sample00001/", limit: 10 } },
  ],
};
