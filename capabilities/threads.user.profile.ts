import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a public Threads profile has in common: handle in, and username,
// id, name, bio, followers, verified and avatar out.
export const threadsUserProfile: CapabilityDefinition = {
  name: "threads.user.profile",
  meta: {
    title: "Get a Threads user's profile",
    topics: ["social"],
    subject: "threads",
    summary:
      "Fetch a public Threads account's display name, bio, follower count and verification status.",
    description:
      "Asks the providers that serve it, one after another, for the public Threads profile of `username` (with or without leading `@`). Returns `username`, and where available `id`, `name`, `bio`, `followers`, `verified` and `image_url`. An unknown or private account ends with no result.",
    notes: ["Leading `@` is stripped automatically if provided."],
  },
  input: {
    type: "object",
    properties: {
      username: { type: "string", minLength: 1 },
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
      verified: { type: "boolean" },
      image_url: { type: "string" },
    },
    required: ["username"],
  },
  examples: [{ input: { username: "instagram" } }],
};
