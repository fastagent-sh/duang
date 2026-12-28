import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every patent search provider has in common: a keyword or patent query in, and matching
// patent records with publication number, title, assignee, inventor, dates, snippet, and URL out.
export const patentsSearch: CapabilityDefinition = {
  name: "patents.search",
  meta: {
    title: "Search global patents",
    topics: ["papers"],
    subject: "patents",
    summary:
      "Search global patent filings and granted patents by keyword, assignee, or inventor.",
    description:
      "Asks the providers that serve it, one after another, for patent publications matching `query` (such as technology keywords, company assignees, or inventors), up to `limit` results where supported. Returns `patents`, each with `title` and where available `patent_id`, `publication_number`, `snippet`, `inventor`, `assignee`, `filing_date`, `grant_date`, `publication_date`, `url` and `pdf_url`. A query that finds nothing ends with no result.",
    notes: [
      "Covers international patent authorities indexed by Google Patents (US, EP, WO, CN, JP, KR, CA, and more).",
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
      patents: {
        type: "array",
        items: {
          type: "object",
          properties: {
            patent_id: { type: "string" },
            publication_number: { type: "string" },
            title: { type: "string" },
            snippet: { type: "string" },
            inventor: { type: "string" },
            assignee: { type: "string" },
            filing_date: { type: "string" },
            grant_date: { type: "string" },
            publication_date: { type: "string" },
            url: { type: "string" },
            pdf_url: { type: "string" },
          },
          required: ["title"],
        },
      },
    },
    required: ["patents"],
  },
  examples: [
    { input: { query: "coffee" } },
    { input: { query: "solid state battery", limit: 10 } },
  ],
};
