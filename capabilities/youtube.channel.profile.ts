import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a YouTube channel has in common: the handle in, and the channel's
// id, name, description, subscribers, videos, total views and verification out.
export const youtubeChannelProfile: CapabilityDefinition = {
  name: "youtube.channel.profile",
  meta: {
    title: "Get a YouTube channel's profile",
    topics: ["social"],
    subject: "youtube",
    summary:
      "The public profile of a YouTube channel: name, subscribers, views and videos.",
    description:
      "Asks the providers that serve it, one after another, for the public profile of the YouTube channel with this `handle` (with or without `@`). Returns `id` and `name` and, where the provider says them, `handle`, `url`, `description`, `subscribers`, `videos`, `views`, `country` and `verified`. A channel that does not exist ends with no result.",
    notes: ["YouTube rounds displayed subscriber counts for large channels."],
  },
  input: {
    type: "object",
    properties: {
      handle: { type: "string", pattern: "^@?[A-Za-z0-9._-]{2,64}$" },
    },
    required: ["handle"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      handle: { type: "string" },
      name: { type: "string" },
      url: { type: "string" },
      description: { type: "string" },
      subscribers: { type: "integer" },
      videos: { type: "integer" },
      views: { type: "integer" },
      country: { type: "string" },
      verified: { type: "boolean" },
    },
    required: ["name"],
  },
  examples: [
    { input: { handle: "NASA" } },
    { input: { handle: "@CloudflareDevelopers" } },
  ],
};
