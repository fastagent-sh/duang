import {
  at,
  decline,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { entries, isoOf, listOf, num, textOf, wholeOf } from "../serve";
import getLibraryDocsFixture from "./fixtures/get-library-docs.json" with {
  type: "json",
};
import searchLibrariesFixture from "./fixtures/search-libraries.json" with {
  type: "json",
};
import { logo } from "./logo";

// Context7 (`context7.com/api/v1`) indexes up-to-date documentation and code examples for open-source
// libraries and frameworks. Public search and snippet retrieval work anonymously with no API key.

const ORIGIN = "https://context7.com";

const searchLibraries: OperationDefinition = {
  name: "search-libraries",
  meta: {
    summary:
      "Search Context7 indexed libraries and documentation repositories.",
    description:
      "Resolves a library or framework name (`query`) to matching Context7 library IDs (e.g. `/reactjs/react.dev`), snippet counts, GitHub stars, and trust scores.",
  },
  examples: [{ input: { query: { query: "react" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      query: { type: "string", minLength: 1 },
    },
    required: ["query"],
  }),
  output: {
    type: "object",
    properties: {
      results: { type: "array", items: { type: "object" } },
    },
    required: ["results"],
  },
  noResult: {
    when: ({ response }) => {
      const results = at(response.body, "results");
      return (
        response.status === 200 &&
        Array.isArray(results) &&
        results.length === 0
      );
    },
  },
  request: {
    method: "GET",
    path: "/api/v1/search",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "docs.libraries.search",
    input: (asked) => ({ query: { query: String(asked.query) } }),
    output: ({ input, response }) => {
      const limit = typeof input.limit === "number" ? input.limit : undefined;
      const raw = listOf(at(response.body, "results"));
      const sliced = limit !== undefined ? raw.slice(0, limit) : raw;
      return {
        libraries: entries(
          sliced,
          (item) => {
            const stars = wholeOf(at(item, "stars"));
            return {
              id: textOf(at(item, "id")),
              title: textOf(at(item, "title")),
              description: textOf(at(item, "description")),
              snippets: wholeOf(at(item, "totalSnippets")),
              stars: stars !== undefined && stars >= 0 ? stars : undefined,
              trust_score: num(at(item, "trustScore")),
              updated_at: isoOf(at(item, "lastUpdateDate")),
            };
          },
          ["id", "title"],
        ),
      };
    },
  },
};

const getLibraryDocs: OperationDefinition = {
  name: "get-library-docs",
  meta: {
    summary: "Fetch focused documentation snippets for one Context7 library.",
    description:
      "Returns structured code examples and API documentation snippets for `{owner}/{repo}` (from `search-libraries`), optionally filtered by `topic` and capped at `tokens`.",
  },
  examples: [
    {
      input: {
        path: { owner: "reactjs", repo: "react.dev" },
        query: { type: "json", topic: "useEffect", tokens: 500 },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      owner: { type: "string", minLength: 1, pattern: "^[A-Za-z0-9._-]+$" },
      repo: { type: "string", minLength: 1, pattern: "^[A-Za-z0-9._-]+$" },
    },
    query: {
      type: { type: "string", enum: ["json"] },
      topic: { type: "string", minLength: 1 },
      tokens: { type: "integer", minimum: 100, maximum: 20000 },
    },
  }),
  output: {
    type: "object",
    properties: {
      snippets: { type: "array", items: { type: "object" } },
    },
    required: ["snippets"],
  },
  noResult: {
    when: ({ response }) => {
      if (response.status === 404) return true;
      const snippets = at(response.body, "snippets");
      return (
        response.status === 200 &&
        Array.isArray(snippets) &&
        snippets.length === 0
      );
    },
  },
  request: {
    method: "GET",
    path: "/api/v1/{owner}/{repo}",
    headers: { accept: "application/json" },
  },
  capability: {
    name: "docs.library.snippets",
    input: (asked) => {
      const cleaned = String(asked.library_id).replace(/^\/+/, "");
      const parts = cleaned.split("/");
      const owner = parts[0];
      const repo = parts[1];
      if (parts.length !== 2 || !owner || !repo) {
        return decline(
          "library_id must be in owner/repo format (for example /reactjs/react.dev)",
          "library_id",
        );
      }
      return {
        path: { owner, repo },
        query: {
          type: "json",
          ...(typeof asked.topic === "string" ? { topic: asked.topic } : {}),
          ...(typeof asked.tokens === "number" ? { tokens: asked.tokens } : {}),
        },
      };
    },
    output: ({ response }) => ({
      snippets: entries(
        at(response.body, "snippets"),
        (item) => {
          const codeBlocks = listOf(at(item, "codeList"))
            .map((entry) => textOf(at(entry, "code")))
            .filter((block): block is string => block !== undefined);
          return {
            title: textOf(at(item, "codeTitle")),
            description: textOf(at(item, "codeDescription")),
            source_url: textOf(at(item, "codeId")),
            language: textOf(at(item, "codeLanguage")),
            code: codeBlocks.length > 0 ? codeBlocks.join("\n\n") : undefined,
          };
        },
        ["title"],
      ),
    }),
  },
};

export const context7: ProviderDefinition = {
  name: "context7",
  hosts: [ORIGIN],
  meta: {
    title: "Context7",
    topics: ["code"],
    kind: "data",
    logo,
    summary:
      "Up-to-date open-source library documentation search and version-accurate code snippets for AI coding agents.",
    homepage: "https://context7.com",
    documentation: "https://context7.com/docs",
    ask: [
      {
        say: "Find the Context7 library ID for React official documentation.",
        operation: "search-libraries",
        sample: sampleOf(searchLibrariesFixture, ["results"]),
        reply:
          "Top match: `/reactjs/react.dev` (**React**, 5,023 snippets, trust score 9.7).",
      },
      {
        say: "Fetch React useEffect documentation snippets from Context7.",
        operation: "get-library-docs",
        sample: sampleOf(getLibraryDocsFixture, ["snippets"]),
        reply:
          "Returned 3 React `useEffect` snippets covering the hook signature, top-level declaration, and import.",
      },
    ],
  },
  operations: [searchLibraries, getLibraryDocs],
};
