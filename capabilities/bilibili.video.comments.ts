import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads comments on a Bilibili video by numeric AV ID (`aid`) has in
// common: aid and optional limit in, and comments with id, author, text, likes and timestamp out.
export const bilibiliVideoComments: CapabilityDefinition = {
  name: "bilibili.video.comments",
  meta: {
    title: "List comments on a Bilibili video",
    topics: ["social"],
    subject: "bilibili",
    summary:
      "Fetch public comments on a Bilibili video by numeric AV ID (`aid`) with authors, text and likes.",
    description:
      "Asks the providers that serve it, one after another, for public comments on the Bilibili video with numeric `aid` (AV ID), up to `limit` comments (20 unless another is given). Returns `comments`, each with `id`, `text`, and where available `author`, `likes` and `created_at`. A video with no comments ends with no result.",
    notes: ["Requires the numeric `aid` (AV ID) of the Bilibili video."],
  },
  input: {
    type: "object",
    properties: {
      aid: { type: "string", pattern: "^[0-9]{1,20}$" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["aid"],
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
            created_at: { type: "string" },
          },
          required: ["id", "text"],
        },
      },
    },
    required: ["comments"],
  },
  examples: [{ input: { aid: "9000000001", limit: 10 } }],
};
