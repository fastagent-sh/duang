import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Hacker News stories has in common: a query and optional limit,
// and matching stories with id, title, url, author, points, comments and publish time.
export const hackernewsStoriesSearch: CapabilityDefinition = {
  name: "hackernews.stories.search",
  meta: {
    title: "Search Hacker News stories",
    topics: ["social"],
    subject: "hacker-news",
    summary:
      "Search Hacker News discussions and stories by keyword, with points and comment counts.",
    description:
      "Asks the providers that serve it, one after another, for Hacker News stories matching `query`, up to `limit` stories (20 unless another is given). Returns `stories`, each with `id`, `title`, and where available `url`, `hn_url`, `author`, `points`, `comments` and `created_at`. A query that finds nothing ends with no result.",
    notes: [
      "Stories without an external link (such as Ask HN) include their `hn_url`.",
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
      stories: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
            hn_url: { type: "string" },
            author: { type: "string" },
            points: { type: "integer" },
            comments: { type: "integer" },
            created_at: { type: "string" },
          },
          required: ["id", "title"],
        },
      },
    },
    required: ["stories"],
  },
  examples: [
    { input: { query: "duckdb", limit: 5 } },
    { input: { query: "cloudflare workers" } },
  ],
};
