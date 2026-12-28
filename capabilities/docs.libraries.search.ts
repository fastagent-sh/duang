import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const docsLibrariesSearch: CapabilityDefinition = {
  name: "docs.libraries.search",
  meta: {
    title: "Search open-source library documentation indexes",
    topics: ["code"],
    subject: "packages",
    summary:
      "Resolve a framework or package name to its documentation library ID, snippet count, and trust score.",
    description:
      "Searches indexed developer documentation libraries (such as React, Next.js, Effect, TanStack Router, or Hono) by `query`. Returns `libraries` with `id` (in `owner/repo` form for `docs.library.snippets`), `title`, `description`, `snippets`, `stars`, and `trust_score`.",
    notes: [
      "Pass the returned `owner` and `repo` (from `id`) to `docs.library.snippets` to fetch focused API reference snippets.",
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
      libraries: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            description: { type: "string" },
            snippets: { type: "integer" },
            stars: { type: "integer" },
            trust_score: { type: "number" },
            updated_at: { type: "string" },
          },
          required: ["id", "title"],
        },
      },
    },
    required: ["libraries"],
  },
  examples: [
    { input: { query: "react" } },
    { input: { query: "tanstack router", limit: 5 } },
  ],
};
