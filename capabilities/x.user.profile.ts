import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads the public profile of an X (Twitter) account has in common: the
// handle in, and the account's name, bio, counts and whether it is verified out. What a provider
// adds (the pinned tweets, the withheld countries, the ability to be messaged) is named and shaped by
// the provider, so it is not here.
export const xUserProfile: CapabilityDefinition = {
  name: "x.user.profile",
  meta: {
    title: "Get an X account's profile",
    topics: ["social"],
    subject: "x",
    summary:
      "The public profile of an X (Twitter) account: name, bio, followers and counts.",
    description:
      "Asks the providers that serve it, one after another, for the public profile of the X (Twitter) account with this `username`, without the `@`. Returns the `username`, and where the provider says them, the account's `id`, `name`, `description` (the bio), `location`, `followers` and `following` counts, the number of its `tweets`, whether it is `verified`, when it was created (`created_at`) and the address of its picture (`image_url`). An account that does not exist is not an error: the next provider is asked.",
    notes: [
      "A provider counts followers as X shows them at the time it reads the account, which can be minutes old.",
      "A protected account shows its profile and nothing else.",
    ],
  },
  input: {
    type: "object",
    properties: {
      username: { type: "string", pattern: "^@?[A-Za-z0-9_]{1,15}$" },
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
      description: { type: "string" },
      location: { type: "string" },
      followers: { type: "integer" },
      following: { type: "integer" },
      tweets: { type: "integer" },
      verified: { type: "boolean" },
      created_at: { type: "string" },
      image_url: { type: "string" },
    },
    required: ["username"],
  },
  examples: [{ input: { username: "NASA" } }, { input: { username: "@NASA" } }],
};
