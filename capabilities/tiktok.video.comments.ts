import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads comments on a TikTok video has in common: video_id and optional
// limit in, and comments with id, author, text, likes, replies and timestamp out.
export const tiktokVideoComments: CapabilityDefinition = {
  name: "tiktok.video.comments",
  meta: {
    title: "List comments on a TikTok video",
    topics: ["social"],
    subject: "tiktok",
    summary:
      "Fetch public comments on a TikTok video with authors, comment text, likes and reply counts.",
    description:
      "Asks the providers that serve it, one after another, for public comments on the TikTok video `video_id`, up to `limit` comments (20 unless another is given). Returns `comments`, each with `id`, `text`, and where available `author`, `likes`, `replies` and `created_at`. A video with no comments ends with no result.",
    notes: ["Returns top-level public comments in TikTok's default order."],
  },
  input: {
    type: "object",
    properties: {
      video_id: { type: "string", pattern: "^[0-9]{10,25}$" },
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
            created_at: { type: "string" },
          },
          required: ["id", "text"],
        },
      },
    },
    required: ["comments"],
  },
  examples: [{ input: { video_id: "7106594312292453675", limit: 10 } }],
};
