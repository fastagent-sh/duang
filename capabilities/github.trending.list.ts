import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists GitHub Trending repositories has in common: optional language and
// limit in, and trending repos with rank, full_name, url, description, language, stars and forks.
export const githubTrendingList: CapabilityDefinition = {
  name: "github.trending.list",
  meta: {
    title: "List trending GitHub repositories",
    topics: ["code"],
    subject: "github",
    summary:
      "Get currently trending open-source repositories on GitHub with star counts, daily growth and languages.",
    description:
      "Asks the providers that serve it, one after another, for currently trending GitHub repositories, optionally filtered by programming `language` and up to `limit` repositories (20 unless another is given). Returns `repositories`, each with `full_name`, `url`, and where available `rank`, `description`, `language`, `stars`, `forks` and `stars_today`.",
    notes: ["Requires no GitHub OAuth connection."],
  },
  input: {
    type: "object",
    properties: {
      language: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      repositories: {
        type: "array",
        items: {
          type: "object",
          properties: {
            rank: { type: "integer" },
            full_name: { type: "string" },
            url: { type: "string" },
            description: { type: "string" },
            language: { type: "string" },
            stars: { type: "integer" },
            forks: { type: "integer" },
            stars_today: { type: "integer" },
          },
          required: ["full_name", "url"],
        },
      },
    },
    required: ["repositories"],
  },
  examples: [{ input: {} }, { input: { language: "typescript", limit: 10 } }],
};
