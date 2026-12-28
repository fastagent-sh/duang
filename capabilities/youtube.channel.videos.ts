import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists a YouTube channel's uploaded videos has in common: channel_id and
// optional limit in, and videos with id, title, url, views, duration and published time out.
export const youtubeChannelVideos: CapabilityDefinition = {
  name: "youtube.channel.videos",
  meta: {
    title: "List a YouTube channel's videos",
    topics: ["social"],
    subject: "youtube",
    summary:
      "Fetch recent public videos uploaded by a YouTube channel ID with titles, views and URLs.",
    description:
      "Asks the providers that serve it, one after another, for recent public videos from the YouTube channel `channel_id` (such as `UCsample0000000000000001`), up to `limit` videos (20 unless another is given). Returns `videos`, each with `id`, `title`, `url`, and where available `views`, `duration`, `published_at` and `thumbnail_url`. An unknown or empty channel ends with no result.",
    notes: [
      "Use `youtube.channel.profile` to resolve a handle into a `channel_id`.",
    ],
  },
  input: {
    type: "object",
    properties: {
      channel_id: { type: "string", pattern: "^UC[A-Za-z0-9_-]{18,30}$" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["channel_id"],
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
            title: { type: "string" },
            url: { type: "string" },
            views: { type: "integer" },
            duration: { type: "string" },
            published_at: { type: "string" },
            thumbnail_url: { type: "string" },
          },
          required: ["id", "title", "url"],
        },
      },
    },
    required: ["videos"],
  },
  examples: [{ input: { channel_id: "UCsample0000000000000001", limit: 10 } }],
};
