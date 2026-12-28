import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that returns structured corporate financial statement facts has in common:
// a company identifier (SEC CIK) in, and normalized headline figures plus recent structured facts out.
export const stocksFinancialsGet: CapabilityDefinition = {
  name: "stocks.financials.get",
  meta: {
    title: "Get company financial statements (XBRL)",
    topics: ["stocks"],
    subject: "stocks",
    summary:
      "Fetch structured company financial metrics (revenue, net income, assets, liabilities, cash flow, EPS, and latest XBRL facts) by SEC CIK.",
    description:
      "Asks the providers that serve it, one after another, for structured financial statement facts for the US public company identified by `cik` (numeric CIK such as `320193` or `CIK0000320193`; look up a company's CIK with `stocks.filings.search` first). Returns `cik`, `entity_name`, headline financial fields where reported (`revenue`, `net_income`, `assets`, `liabilities`, `operating_cash_flow`, `cash`, `eps_diluted`, `shares_outstanding`), and `facts` (the latest reported value per accounting concept with `tag`, `unit`, `value`, `form`, `period_end` and `filed_at`). A CIK with no financial facts ends with no result.",
    notes: [
      "Covers US public companies that file XBRL statements with SEC EDGAR.",
      "Pair with `stocks.filings.search` or `stocks.quote` for complete company research.",
    ],
  },
  input: {
    type: "object",
    properties: {
      cik: {
        type: "string",
        pattern: "^(CIK)?[0-9]{1,10}$",
      },
    },
    required: ["cik"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      cik: { type: "string" },
      entity_name: { type: "string" },
      revenue: { type: "number" },
      net_income: { type: "number" },
      assets: { type: "number" },
      liabilities: { type: "number" },
      operating_cash_flow: { type: "number" },
      cash: { type: "number" },
      eps_diluted: { type: "number" },
      shares_outstanding: { type: "number" },
      facts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            tag: { type: "string" },
            label: { type: "string" },
            unit: { type: "string" },
            value: { type: "number" },
            period_end: { type: "string" },
            filed_at: { type: "string" },
            form: { type: "string" },
            fiscal_year: { type: "integer" },
            fiscal_period: { type: "string" },
          },
          required: ["tag", "unit", "value"],
        },
      },
    },
    required: ["cik", "entity_name", "facts"],
  },
  examples: [
    { input: { cik: "0000320193" } },
    { input: { cik: "CIK0000320193" } },
  ],
};
