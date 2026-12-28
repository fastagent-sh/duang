import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that fetches Instagram hashtag posts has in common: a hashtag (with or
// without leading #) and optional limit in, and matching posts with id, shortcode, url, caption,
// author, engagement and timestamp out.
export const instagramHashtagPosts: CapabilityDefinition = {
  name: "instagram.hashtag.posts",
  meta: {
    title: "Search Instagram posts by hashtag",
    topics: ["social"],
    subject: "instagram",
    summary:
      "Fetch public Instagram posts tagged with a hashtag, with captions, URLs and engagement counts.",
    description:
      "Asks the providers that serve it, one after another, for public Instagram posts tagged with `hashtag` (leading `#` optional), up to `limit` posts (20 unless another is given). Returns `posts`, each with `id`, and where available `shortcode`, `url`, `caption`, `author`, `created_at`, `likes` and `comments`. A hashtag with no public posts ends with no result.",
    notes: ["Leading `#` is stripped automatically if provided."],
  },
  input: {
    type: "object",
    properties: {
      hashtag: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["hashtag"],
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
          },
          required: ["id"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [
    { input: { hashtag: "coffee" } },
    { input: { hashtag: "#espresso", limit: 10 } },
  ],
};
