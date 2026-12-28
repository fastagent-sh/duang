import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a Bluesky account profile has in common: handle in, and handle,
// did, name, bio, followers, following, posts, created_at and avatar out.
export const blueskyUserProfile: CapabilityDefinition = {
  name: "bluesky.user.profile",
  meta: {
    title: "Get a Bluesky user's profile",
    topics: ["social"],
    subject: "bluesky",
    summary:
      "Fetch a Bluesky account's DID, display name, bio, follower count and post count.",
    description:
      "Asks the providers that serve it, one after another, for the Bluesky profile of `handle` (such as `bsky.app`, with or without leading `@`). Returns `handle`, and where available `did`, `name`, `bio`, `followers`, `following`, `posts`, `created_at` and `image_url`. An unknown handle ends with no result.",
    notes: ["Accepts standard Bluesky handles or custom domains."],
  },
  input: {
    type: "object",
    properties: {
      handle: { type: "string", minLength: 1 },
    },
    required: ["handle"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      handle: { type: "string" },
      did: { type: "string" },
      name: { type: "string" },
      bio: { type: "string" },
      followers: { type: "integer" },
      following: { type: "integer" },
      posts: { type: "integer" },
      created_at: { type: "string" },
      image_url: { type: "string" },
    },
    required: ["handle"],
  },
  examples: [{ input: { handle: "bsky.app" } }],
};
