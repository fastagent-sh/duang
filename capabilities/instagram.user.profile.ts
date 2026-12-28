import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a public Instagram profile has in common: the username in, and the
// account's display name, bio, follower/following/post counts and verification out.
export const instagramUserProfile: CapabilityDefinition = {
  name: "instagram.user.profile",
  meta: {
    title: "Get an Instagram account's profile",
    topics: ["social"],
    subject: "instagram",
    summary:
      "The public profile of an Instagram account: name, bio, followers and posts.",
    description:
      "Asks the providers that serve it, one after another, for the public profile of the Instagram account with this `username` (with or without `@`). Returns `username` and, where the provider says them, `id`, `name`, `bio`, `followers`, `following`, `posts`, `verified`, `private` and `image_url`. An account that does not exist ends with no result.",
    notes: ["Private accounts return profile metadata only."],
  },
  input: {
    type: "object",
    properties: {
      username: { type: "string", pattern: "^@?[A-Za-z0-9._]{1,30}$" },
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
      posts: { type: "integer" },
      verified: { type: "boolean" },
      private: { type: "boolean" },
      image_url: { type: "string" },
    },
    required: ["username"],
  },
  examples: [
    { input: { username: "instagram" } },
    { input: { username: "@nasa" } },
  ],
};
