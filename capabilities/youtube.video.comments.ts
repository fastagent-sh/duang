import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads comments on a YouTube video has in common: video_id and optional
// limit in, and comments with id, author, text, likes, replies and published time out.
export const youtubeVideoComments: CapabilityDefinition = {
  name: "youtube.video.comments",
  meta: {
    title: "List comments on a YouTube video",
    topics: ["social"],
    subject: "youtube",
    summary:
      "Fetch top public comments on a YouTube video with authors, text, likes and reply counts.",
    description:
      "Asks the providers that serve it, one after another, for public comments on the YouTube video `video_id`, up to `limit` comments (20 unless another is given). Returns `comments`, each with `id`, `text`, and where available `author`, `likes`, `replies` and `published_at`. A video with comments disabled or empty ends with no result.",
    notes: ["Returns top-level public comments in YouTube's default ranking."],
  },
  input: {
    type: "object",
    properties: {
      video_id: { type: "string", pattern: "^[A-Za-z0-9_-]{11}$" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["video_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      comments: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            author: { type: "string" },
            text: { type: "string" },
            likes: { type: "integer" },
            replies: { type: "integer" },
            published_at: { type: "string" },
          },
          required: ["id", "text"],
        },
      },
    },
    required: ["comments"],
  },
  examples: [{ input: { video_id: "sample00001", limit: 10 } }],
};
