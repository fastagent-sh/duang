import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches YouTube videos has in common: a query and the matching videos,
// each with its id, title, url, channel, view count and duration where available.
export const youtubeVideosSearch: CapabilityDefinition = {
  name: "youtube.videos.search",
  meta: {
    title: "Search YouTube videos",
    topics: ["social"],
    subject: "youtube",
    summary:
      "Search YouTube for videos matching a query, with channel and views.",
    description:
      "Asks the providers that serve it, one after another, for YouTube videos matching `query`, up to `limit` of them (20 unless another is given). Returns `videos`, each with `id`, `title`, `url` and, where the provider says them, `channel`, `views`, `duration_seconds`, `published_at` and `thumbnail_url`. A query that finds nothing ends with no result.",
    notes: [
      "Use `youtube.video.transcript` with a video's URL to read its spoken transcript.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 20 },
    },
    required: ["query"],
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
            channel: { type: "string" },
            views: { type: "integer" },
            duration_seconds: { type: "integer" },
            published_at: { type: "string" },
            thumbnail_url: { type: "string" },
          },
          required: ["id", "title", "url"],
        },
      },
    },
    required: ["videos"],
  },
  examples: [
    { input: { query: "cloudflare workers" } },
    { input: { query: "typescript tutorial", limit: 5 } },
  ],
};
