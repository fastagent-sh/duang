import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Xiaohongshu (RED) notes has in common: a keyword query and
// optional limit, returning matching notes with id, title, author, url, likes, collects, comments.
export const xiaohongshuNotesSearch: CapabilityDefinition = {
  name: "xiaohongshu.notes.search",
  meta: {
    title: "Search Xiaohongshu (RED) notes",
    topics: ["social"],
    subject: "xiaohongshu",
    summary:
      "Search Xiaohongshu notes by keyword with title, creator, likes, saves and comments.",
    description:
      "Asks the providers that serve it, one after another, for public Xiaohongshu (RED) notes matching `query`, up to `limit` notes (20 unless another is given). Returns `notes`, each with `id`, `title`, and where available `description`, `type`, `author`, `url`, `likes`, `collects`, `comments`, `shares`, `created_at` and `image_url`. A query that finds nothing ends with no result.",
    notes: [
      "Engagement metrics reflect public counts displayed on Xiaohongshu at read time.",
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
      notes: {
        type: "array",
        items: {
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
            image_url: { type: "string" },
          },
          required: ["id", "title"],
        },
      },
    },
    required: ["notes"],
  },
  examples: [
    { input: { query: "咖啡" } },
    { input: { query: "露营装备", limit: 5 } },
  ],
};
