import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches public LinkedIn posts by keyword has in common: query and
// optional limit in, and posts with url, text, author, engagement and published timestamp out.
export const linkedinPostsSearch: CapabilityDefinition = {
  name: "linkedin.posts.search",
  meta: {
    title: "Search LinkedIn posts",
    topics: ["social", "gtm"],
    subject: "linkedin",
    summary:
      "Search public LinkedIn posts by keyword with author, text, likes, comments and post URLs.",
    description:
      "Asks the providers that serve it, one after another, for public LinkedIn posts matching `query`, up to `limit` posts (20 unless another is given). Returns `posts`, each with `url`, and where available `id`, `author`, `author_url`, `text`, `likes`, `comments` and `published_at`. A query with no matching posts ends with no result.",
    notes: [
      "Helpful for finding buyer pain points, product mentions and founder discussions on LinkedIn.",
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
      posts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            url: { type: "string" },
            author: { type: "string" },
            author_url: { type: "string" },
            text: { type: "string" },
            likes: { type: "integer" },
            comments: { type: "integer" },
            published_at: { type: "string" },
          },
          required: ["url"],
        },
      },
    },
    required: ["posts"],
  },
  examples: [
    { input: { query: "AI agents" } },
    { input: { query: "B2B outbound", limit: 10 } },
  ],
};
