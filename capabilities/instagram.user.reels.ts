import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists an Instagram account's Reels has in common: a handle and optional
// limit in, and reels with id, shortcode, url, caption, plays, likes, comments and timestamp out.
export const instagramUserReels: CapabilityDefinition = {
  name: "instagram.user.reels",
  meta: {
    title: "List an Instagram user's Reels",
    topics: ["social"],
    subject: "instagram",
    summary:
      "Fetch recent public Instagram Reels for a creator with play counts, likes, comments and captions.",
    description:
      "Asks the providers that serve it, one after another, for recent public Reels published by the Instagram account `username` (with or without leading `@`), up to `limit` items (20 unless another is given). Returns `reels`, each with `id`, and where available `shortcode`, `url`, `caption`, `author`, `created_at`, `plays`, `likes` and `comments`. An unknown or empty Reels feed ends with no result.",
    notes: ["Play counts reflect public figures reported by Instagram."],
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
      reels: {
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
            plays: { type: "integer" },
            likes: { type: "integer" },
            comments: { type: "integer" },
          },
          required: ["id"],
        },
      },
    },
    required: ["reels"],
  },
  examples: [
    { input: { username: "nasa" } },
    { input: { username: "nasa", limit: 5 } },
  ],
};
