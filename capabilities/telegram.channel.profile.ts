import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads a public Telegram channel's info has in common: channel handle in,
// and handle, name, description, url, subscribers, verified and avatar out.
export const telegramChannelProfile: CapabilityDefinition = {
  name: "telegram.channel.profile",
  meta: {
    title: "Get a Telegram channel's profile",
    topics: ["social"],
    subject: "telegram",
    summary:
      "Fetch a public Telegram channel's name, description, subscriber count and verification status.",
    description:
      "Asks the providers that serve it, one after another, for the public Telegram channel `handle` (with or without leading `@`, such as `telegram`). Returns `handle`, `name`, `url`, and where available `description`, `subscribers`, `verified` and `image_url`. A private or unknown channel ends with no result.",
    notes: ["Only public Telegram channels with a username can be read."],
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
      name: { type: "string" },
      url: { type: "string" },
      description: { type: "string" },
      subscribers: { type: "integer" },
      verified: { type: "boolean" },
      image_url: { type: "string" },
    },
    required: ["handle", "name", "url"],
  },
  examples: [{ input: { handle: "telegram" } }],
};
