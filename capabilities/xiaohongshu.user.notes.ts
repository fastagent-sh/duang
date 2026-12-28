import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists a Xiaohongshu user's published notes has in common: user_id and
// optional limit in, and notes with id, title, type, url, likes, timestamp and cover image out.
export const xiaohongshuUserNotes: CapabilityDefinition = {
  name: "xiaohongshu.user.notes",
  meta: {
    title: "List a Xiaohongshu user's notes",
    topics: ["social"],
    subject: "xiaohongshu",
    summary:
      "Fetch recent public notes published by a Xiaohongshu creator with titles, likes and URLs.",
    description:
      "Asks the providers that serve it, one after another, for public notes posted by Xiaohongshu user `user_id`, up to `limit` notes (20 unless another is given). Returns `notes`, each with `id`, `title`, and where available `type`, `author`, `url`, `likes`, `created_at` and `image_url`. An account with no public notes ends with no result.",
    notes: [
      "Pair with `xiaohongshu.note.get` to read full descriptions and engagement metrics.",
    ],
  },
  input: {
    type: "object",
    properties: {
      user_id: { type: "string", minLength: 8 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["user_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      notes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            type: { type: "string" },
            author: { type: "string" },
            url: { type: "string" },
            likes: { type: "integer" },
            created_at: { type: "string" },
            image_url: { type: "string" },
          },
          required: ["id", "title"],
        },
      },
    },
    required: ["notes"],
  },
  examples: [{ input: { user_id: "000000000000000000000001", limit: 10 } }],
};
