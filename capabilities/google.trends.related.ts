import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that fetches Google Trends related queries has in common: a seed query and
// optional country/date window in, and both `rising` and `top` related queries out.
export const googleTrendsRelated: CapabilityDefinition = {
  name: "google.trends.related",
  meta: {
    title: "Get Google Trends related queries",
    topics: ["seo", "analytics"],
    subject: "google-trends",
    summary:
      "Find rising breakout searches and top related queries on Google Trends for a seed term.",
    description:
      "Asks the providers that serve it, one after another, for Google Trends related queries around `query`, optionally narrowed by two-letter `country` and `date` window. Returns `rising` (fast-growing breakout queries) and `top` (most popular related queries), each with `query`, `label` (such as `+2,600%` or `100`) and numeric `value`.",
    notes: [
      "Rising queries highlight emerging consumer demand before keyword tools update monthly search volume.",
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
      rising: {
        type: "array",
        items: {
          type: "object",
          properties: {
            query: { type: "string" },
            label: { type: "string" },
            value: { type: "number" },
          },
          required: ["query"],
        },
      },
      top: {
        type: "array",
        items: {
          type: "object",
          properties: {
            query: { type: "string" },
            label: { type: "string" },
            value: { type: "number" },
          },
          required: ["query"],
        },
      },
    },
    required: ["rising", "top"],
  },
  examples: [
    { input: { query: "coffee" } },
    { input: { query: "matcha", country: "US" } },
  ],
};
