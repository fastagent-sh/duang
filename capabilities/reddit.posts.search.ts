import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches Reddit posts has in common: a query and the matching posts,
// each with its id, title, url, subreddit, author, score, comment count and timestamp.
export const redditPostsSearch: CapabilityDefinition = {
  name: "reddit.posts.search",
  meta: {
    title: "Search Reddit posts",
    topics: ["social"],
    subject: "reddit",
    summary:
      "Search public Reddit discussions matching a query, with votes and comments.",
    description:
      "Asks the providers that serve it, one after another, for public Reddit posts matching `query`, up to `limit` of them (20 unless another is given). Returns `posts`, each with `id`, `title`, `url` and, where the provider says them, `subreddit`, `author`, `score`, `comments`, `created_at` and `snippet`. A query that finds nothing ends with no result.",
    notes: ["Reddit search relevance and freshness vary across providers."],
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
      posts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            url: { type: "string" },
            subreddit: { type: "string" },
            author: { type: "string" },
            score: { type: "integer" },
            comments: { type: "integer" },
            created_at: { type: "string" },
            snippet: { type: "string" },
          },
          required: ["id", "title", "url"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [
    { input: { query: "cloudflare" } },
    { input: { query: "postgresql indexing", limit: 5 } },
  ],
};
