import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a public TikTok profile has in common: the handle in, and the
// account's display name, bio, counts and verification out.
export const tiktokUserProfile: CapabilityDefinition = {
  name: "tiktok.user.profile",
  meta: {
    title: "Get a TikTok account's profile",
    topics: ["social"],
    subject: "tiktok",
    summary:
      "The public profile of a TikTok account: nickname, bio, followers, likes and videos.",
    description:
      "Asks the providers that serve it, one after another, for the public profile of the TikTok account with this `username` (with or without `@`). Returns `username`, and where the provider says them, `id`, `name`, `bio`, `followers`, `following`, `likes`, `videos`, `verified` and `image_url`. An account that does not exist ends with no result.",
    notes: [
      "Follower and like counts reflect what TikTok displays when read and may be rounded for large accounts.",
    ],
  },
  input: {
    type: "object",
    properties: {
      username: { type: "string", pattern: "^@?[A-Za-z0-9._]{1,24}$" },
    },
    required: ["username"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      username: { type: "string" },
      id: { type: "string" },
      name: { type: "string" },
      bio: { type: "string" },
      followers: { type: "integer" },
      following: { type: "integer" },
      likes: { type: "integer" },
      videos: { type: "integer" },
      verified: { type: "boolean" },
      image_url: { type: "string" },
    },
    required: ["username"],
  },
  examples: [
    { input: { username: "tiktok" } },
    { input: { username: "@tiktok" } },
  ],
};
