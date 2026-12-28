import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists messages from a public Telegram channel has in common: channel
// handle and optional limit in, and posts with id, url, text, views, reactions and timestamp out.
export const telegramChannelPosts: CapabilityDefinition = {
  name: "telegram.channel.posts",
  meta: {
    title: "List posts from a Telegram channel",
    topics: ["social"],
    subject: "telegram",
    summary:
      "Fetch recent public messages from a Telegram channel with text, URLs, view counts and timestamps.",
    description:
      "Asks the providers that serve it, one after another, for recent public messages from the Telegram channel `handle` (with or without leading `@`), up to `limit` messages (20 unless another is given). Returns `posts`, each with `id`, `url`, and where available `author`, `text`, `views`, `reactions` and `published_at`. A private or empty channel ends with no result.",
    notes: ["Covers public broadcast channels accessible at `t.me/<handle>`."],
  },
  input: {
    type: "object",
    properties: {
      handle: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["handle"],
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
            url: { type: "string" },
            author: { type: "string" },
            text: { type: "string" },
            views: { type: "integer" },
            reactions: { type: "integer" },
            published_at: { type: "string" },
          },
          required: ["id", "url"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [{ input: { handle: "telegram", limit: 10 } }],
};
