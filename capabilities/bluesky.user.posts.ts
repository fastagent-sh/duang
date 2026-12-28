import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists a Bluesky account's recent posts has in common: handle and
// optional limit in, and posts with uri, author, text, likes, reposts, replies and timestamp out.
export const blueskyUserPosts: CapabilityDefinition = {
  name: "bluesky.user.posts",
  meta: {
    title: "List a Bluesky user's posts",
    topics: ["social"],
    subject: "bluesky",
    summary:
      "Fetch recent public posts from a Bluesky handle with text, URLs, likes, reposts and replies.",
    description:
      "Asks the providers that serve it, one after another, for recent public posts from the Bluesky account `handle` (with or without leading `@`), up to `limit` posts (20 unless another is given). Returns `posts`, each with `uri`, `text`, and where available `url`, `author`, `likes`, `reposts`, `replies` and `created_at`. An unknown or empty account ends with no result.",
    notes: [
      "URLs point to `https://bsky.app/profile/<handle>/post/<rkey>` when derivable.",
    ],
  },
  input: {
    type: "object",
    properties: {
      handle: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["handle"],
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
            uri: { type: "string" },
            url: { type: "string" },
            author: { type: "string" },
            text: { type: "string" },
            likes: { type: "integer" },
            reposts: { type: "integer" },
            replies: { type: "integer" },
            created_at: { type: "string" },
          },
          required: ["uri", "text"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [{ input: { handle: "bsky.app", limit: 10 } }],
};
