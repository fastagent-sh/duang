import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const legalCasesSearch: CapabilityDefinition = {
  name: "legal.cases.search",
  meta: {
    title: "Search US court opinions and case law",
    topics: ["papers"],
    subject: "legal",
    summary:
      "Search US federal and state court opinions with citations, court, judge, filing date, docket number, and excerpt.",
    description:
      "Searches US judicial opinions matching `query`, optionally filtered by `court` (CourtListener court ID such as `scotus`, `ca9`, `dcd`) or filing date (`filed_after`, `filed_before`). Returns `cases` with case name, court, date filed, docket number, judge, citations, citation count, canonical URL, and text snippet.",
    notes: [
      "Results are informational case-law references and not legal advice.",
    ],
  },
  examples: [
    { input: { query: "copyright fair use" } },
    { input: { query: "section 230", court: "ca9" } },
  ],
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      court: {
        type: "string",
        minLength: 1,
        description: "Optional court identifier (e.g. `scotus`, `ca9`, `dcd`).",
      },
      filed_after: {
        type: "string",
        pattern: "^\\d{4}-\\d{2}-\\d{2}$",
        description: "Minimum filing date (YYYY-MM-DD).",
      },
      filed_before: {
        type: "string",
        pattern: "^\\d{4}-\\d{2}-\\d{2}$",
        description: "Maximum filing date (YYYY-MM-DD).",
      },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      total_count: { type: "integer" },
      cases: {
        type: "array",
        items: {
          type: "object",
          properties: {
            case_name: { type: "string", minLength: 1 },
            url: { type: "string", minLength: 1 },
            court: { type: "string" },
            court_id: { type: "string" },
            date_filed: { type: "string" },
            docket_number: { type: "string" },
            judge: { type: "string" },
            citations: { type: "array", items: { type: "string" } },
            cite_count: { type: "integer" },
            snippet: { type: "string" },
          },
          required: ["case_name", "url"],
          additionalProperties: false,
        },
      },
    },
    required: ["cases"],
    additionalProperties: false,
  },
};
