import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Zhihu answers and articles has in common: query and optional
// limit in, and matching items with id, type, title, excerpt, author, upvotes and comments out.
export const zhihuContentSearch: CapabilityDefinition = {
  name: "zhihu.content.search",
  meta: {
    title: "Search Zhihu answers and articles",
    topics: ["social"],
    subject: "zhihu",
    summary:
      "Search public Zhihu Q&A answers and articles by keyword with titles, excerpts and upvote counts.",
    description:
      "Asks the providers that serve it, one after another, for public Zhihu answers and articles matching `query`, up to `limit` items (20 unless another is given). Returns `results`, each with `id`, `title`, and where available `type`, `excerpt`, `author`, `upvotes`, `comments` and `url`. A query with no results ends with no result.",
    notes: [
      "HTML emphasis tags from Zhihu search highlights are stripped automatically.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            type: { type: "string" },
            title: { type: "string" },
            excerpt: { type: "string" },
            author: { type: "string" },
            upvotes: { type: "integer" },
            comments: { type: "integer" },
            url: { type: "string" },
          },
          required: ["id", "title"],
        },
      },
    },
    required: ["results"],
  },
  examples: [{ input: { query: "人工智能", limit: 10 } }],
};
