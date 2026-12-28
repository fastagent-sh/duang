import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that fetches Google Trends interest over time has in common: a query,
// optional country code and date range, and a time series of relative search interest (0–100).
export const googleTrendsInterest: CapabilityDefinition = {
  name: "google.trends.interest",
  meta: {
    title: "Get Google Trends interest over time",
    topics: ["seo", "analytics"],
    subject: "google-trends",
    summary:
      "Track relative Google search interest (0–100) for a keyword over time.",
    description:
      "Asks the providers that serve it, one after another, for Google Trends interest over time for `query`, optionally narrowed by two-letter `country` (such as `US`) and `date` window (such as `today 12-m`, `today 5-y`, `now 7-d`). Returns `points`, each with `date`, `timestamp` (ISO UTC where available) and numeric `value` (0–100).",
    notes: [
      "Values are normalized from 0 to 100 relative to the peak within the selected region and period.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1 },
      country: { type: "string", pattern: "^[A-Z]{2}$" },
      date: { type: "string", minLength: 1 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      query: { type: "string" },
      points: {
        type: "array",
        items: {
          type: "object",
          properties: {
            date: { type: "string" },
            timestamp: { type: "string" },
            value: { type: "number" },
          },
          required: ["date", "value"],
        },
      },
    },
    required: ["points"],
  },
  examples: [
    { input: { query: "coffee" } },
    { input: { query: "ai agents", country: "US", date: "today 12-m" } },
  ],
};
