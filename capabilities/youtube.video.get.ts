import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that fetches metadata for a single YouTube video has in common: video_id in,
// and title, description, channel, duration, views, likes, comments and published_at out.
export const youtubeVideoGet: CapabilityDefinition = {
  name: "youtube.video.get",
  meta: {
    title: "Get a YouTube video's details",
    topics: ["social"],
    subject: "youtube",
    summary:
      "Fetch metadata and engagement stats (views, likes, comments, duration, channel) for a public YouTube video.",
    description:
      "Asks the providers that serve it, one after another, for details of the public YouTube video `video_id` (the 11-character ID from `watch?v=...`). Returns `id`, `title`, `url`, and where available `description`, `channel`, `channel_id`, `duration_seconds`, `views`, `likes`, `comments` and `published_at`. A deleted or private video ends with no result.",
    notes: [
      "Pair with `youtube.video.transcript` and `youtube.video.comments` for full video analysis.",
    ],
  },
  input: {
    type: "object",
    properties: {
      video_id: { type: "string", pattern: "^[A-Za-z0-9_-]{11}$" },
    },
    required: ["video_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      title: { type: "string" },
      url: { type: "string" },
      description: { type: "string" },
      channel: { type: "string" },
      channel_id: { type: "string" },
      duration_seconds: { type: "integer" },
      views: { type: "integer" },
      likes: { type: "integer" },
      comments: { type: "integer" },
      published_at: { type: "string" },
    },
    required: ["id", "title", "url"],
  },
  examples: [{ input: { video_id: "sample00001" } }],
};
