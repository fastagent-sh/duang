import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const docsLibrarySnippets: CapabilityDefinition = {
  name: "docs.library.snippets",
  meta: {
    title: "Fetch up-to-date library documentation snippets",
    topics: ["code"],
    subject: "packages",
    summary:
      "Retrieve version-accurate code examples and API documentation snippets for an open-source library and topic.",
    description:
      "Fetches focused documentation snippets for a library identified by `library_id` (such as `/reactjs/react.dev` or `reactjs/react.dev` from `docs.libraries.search`), filtered by optional `topic` (e.g. `useEffect`, `routing`, `middleware`) and bounded by `tokens`.",
  },
  input: {
    type: "object",
    properties: {
      library_id: {
        type: "string",
        minLength: 3,
        pattern: "^/?[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$",
      },
      topic: { type: "string", minLength: 1 },
      tokens: { type: "integer", minimum: 100, maximum: 20000 },
    },
    required: ["library_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      snippets: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            description: { type: "string" },
            source_url: { type: "string" },
            language: { type: "string" },
            code: { type: "string" },
          },
          required: ["title"],
        },
      },
    },
    required: ["snippets"],
  },
  examples: [
    {
      input: {
        library_id: "/reactjs/react.dev",
        topic: "useEffect",
        tokens: 1000,
      },
    },
  ],
};
