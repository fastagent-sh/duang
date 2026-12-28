import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const wikipediaArticlesSearch: CapabilityDefinition = {
  name: "wikipedia.articles.search",
  meta: {
    title: "Search Wikipedia articles",
    topics: ["web", "papers"],
    subject: "wikipedia",
    summary:
      "Search English Wikipedia articles and return canonical titles, page keys, descriptions, excerpts, and URLs.",
    description:
      "Asks the providers that serve it, one after another, for English Wikipedia articles matching `query`, up to `limit` results (10 unless another is given). Returns `articles`, each with `title`, `key`, `url`, and where available `description`, `excerpt`, and `thumbnail_url`. Pass `key` or `title` to `wikipedia.article.summary` to read a clean structured summary and Wikidata QID.",
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1, maxLength: 200 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      articles: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "integer" },
            key: { type: "string" },
            title: { type: "string" },
            description: { type: "string" },
            excerpt: { type: "string" },
            url: { type: "string" },
            thumbnail_url: { type: "string" },
          },
          required: ["key", "title", "url"],
        },
      },
    },
    required: ["articles"],
  },
  examples: [
    { input: { query: "Model Context Protocol", limit: 3 } },
    { input: { query: "PostgreSQL" } },
  ],
};
