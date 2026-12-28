import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists a TikTok account's videos has in common: the handle in, and the
// account's public videos out with their descriptions, publish times and engagement counts.
export const tiktokUserVideos: CapabilityDefinition = {
  name: "tiktok.user.videos",
  meta: {
    title: "Get a TikTok account's videos",
    topics: ["social"],
    subject: "tiktok",
    summary:
      "The public videos posted by a TikTok account, with engagement counts.",
    description:
      "Asks the providers that serve it, one after another, for the public videos of the TikTok account with this `username` (with or without `@`), up to `limit` of them (20 unless another is given). Returns `videos`, each with `id` and, where the provider says them, `url`, `description`, `created_at`, `views`, `likes`, `comments` and `shares`. An account with no public videos ends with no result.",
    notes: ["Private accounts return no videos."],
  },
  input: {
    type: "object",
    properties: {
      username: { type: "string", pattern: "^@?[A-Za-z0-9._]{1,24}$" },
      limit: { type: "integer", minimum: 1, maximum: 20 },
    },
    required: ["username"],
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
            id: { type: "string" },
            url: { type: "string" },
            description: { type: "string" },
            created_at: { type: "string" },
            views: { type: "integer" },
            likes: { type: "integer" },
            comments: { type: "integer" },
            shares: { type: "integer" },
          },
          required: ["id"],
        },
      },
    },
    required: ["videos"],
  },
  examples: [
    { input: { username: "tiktok" } },
    { input: { username: "@tiktok", limit: 5 } },
  ],
};
