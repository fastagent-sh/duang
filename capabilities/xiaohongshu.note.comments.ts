import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads comments on a Xiaohongshu note has in common: note_id and optional
// limit in, and comments with id, author, text, likes, replies and timestamp out.
export const xiaohongshuNoteComments: CapabilityDefinition = {
  name: "xiaohongshu.note.comments",
  meta: {
    title: "List comments on a Xiaohongshu note",
    topics: ["social"],
    subject: "xiaohongshu",
    summary:
      "Fetch public comments on a Xiaohongshu note with authors, text, likes and reply counts.",
    description:
      "Asks the providers that serve it, one after another, for public comments on the Xiaohongshu note `note_id`, up to `limit` comments (20 unless another is given). Returns `comments`, each with `id`, `text`, and where available `author`, `likes`, `replies` and `created_at`. A note with no comments ends with no result.",
    notes: ["Returns top-level public comments displayed on Xiaohongshu."],
  },
  input: {
    type: "object",
    properties: {
      note_id: { type: "string", minLength: 8 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["note_id"],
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
  examples: [{ input: { note_id: "000000000000000000000001", limit: 10 } }],
};
