import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches public corporate regulatory filings has in common: a text
// query, optional form type (such as `10-K`), date range and limit, and matching filings out.
export const stocksFilingsSearch: CapabilityDefinition = {
  name: "stocks.filings.search",
  meta: {
    title: "Search SEC company filings",
    topics: ["stocks"],
    subject: "stocks",
    summary:
      "Full-text search across SEC EDGAR filings (10-K, 10-Q, 8-K, S-1, and more).",
    description:
      "Asks the providers that serve it, one after another, for regulatory filings matching `query`, optionally filtered by `forms` (comma-separated form types such as `10-K,10-Q`), `start_date` and `end_date` (`YYYY-MM-DD`), up to `limit` filings (20 unless another is given). Returns `filings`, each with `form`, `filed_at`, `company`, `cik`, `accession_number` and `period_ending`. A query that finds nothing ends with no result.",
    notes: ["Covers public filings indexed by SEC EDGAR."],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      forms: { type: "string", minLength: 1 },
      start_date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
      end_date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      filings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            form: { type: "string" },
            filed_at: { type: "string" },
            company: { type: "string" },
            cik: { type: "string" },
            accession_number: { type: "string" },
            period_ending: { type: "string" },
          },
          required: ["form", "filed_at"],
        },
      },
    },
    required: ["filings"],
  },
  examples: [
    { input: { query: '"supply chain"', forms: "10-K" } },
    {
      input: {
        query: "artificial intelligence",
        forms: "10-K",
        start_date: "2024-01-01",
        end_date: "2024-12-31",
        limit: 5,
      },
    },
  ],
};
