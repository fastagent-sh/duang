import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that fetches a single Xiaohongshu note by ID has in common: note_id in, and
// title, description, author, url, likes, collects, comments, shares and publish time out.
export const xiaohongshuNoteGet: CapabilityDefinition = {
  name: "xiaohongshu.note.get",
  meta: {
    title: "Get a Xiaohongshu note's details",
    topics: ["social"],
    subject: "xiaohongshu",
    summary:
      "Fetch full copy, author and engagement stats (likes, saves, comments, shares) for a Xiaohongshu note.",
    description:
      "Asks the providers that serve it, one after another, for details of the Xiaohongshu note `note_id`. Returns `id`, `title`, and where available `description`, `type`, `author`, `url`, `likes`, `collects`, `comments`, `shares` and `created_at`. A deleted or private note ends with no result.",
    notes: [
      "Pair with `xiaohongshu.note.comments` to analyze audience feedback on the note.",
    ],
  },
  input: {
    type: "object",
    properties: {
      note_id: { type: "string", minLength: 8 },
    },
    required: ["note_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      id: { type: "string" },
      title: { type: "string" },
      description: { type: "string" },
      type: { type: "string" },
      author: { type: "string" },
      url: { type: "string" },
      likes: { type: "integer" },
      collects: { type: "integer" },
      comments: { type: "integer" },
      shares: { type: "integer" },
      created_at: { type: "string" },
    },
    required: ["id", "title"],
  },
  examples: [{ input: { note_id: "000000000000000000000001" } }],
};
