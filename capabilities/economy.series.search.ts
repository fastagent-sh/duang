import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that searches macroeconomic data series has in common: a keyword query and
// matching series with id, title, frequency, units and observation window.
export const economySeriesSearch: CapabilityDefinition = {
  name: "economy.series.search",
  meta: {
    title: "Search macroeconomic time series",
    topics: ["economy"],
    subject: "economy",
    summary:
      "Find macroeconomic indicators (CPI, GDP, unemployment, interest rates) and their series IDs.",
    description:
      "Asks the providers that serve it, one after another, for macroeconomic time series matching `query`, up to `limit` series (10 unless another is given). Returns `series`, each with `id`, `title`, and where available `frequency`, `units`, `seasonal_adjustment`, `observation_start` and `observation_end`. Pass a series `id` to `economy.series.observations` to read its values.",
    notes: [
      "Covers 800,000+ US and international macroeconomic series published by FRED.",
    ],
  },
  input: {
    type: "object",
    properties: {
      query: { type: "string", minLength: 1, maxLength: 200 },
      limit: { type: "integer", minimum: 1, maximum: 50 },
    },
    required: ["query"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      series: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            frequency: { type: "string" },
            units: { type: "string" },
            seasonal_adjustment: { type: "string" },
            observation_start: { type: "string" },
            observation_end: { type: "string" },
          },
          required: ["id", "title"],
        },
      },
    },
    required: ["series"],
  },
  examples: [
    { input: { query: "consumer price index", limit: 5 } },
    { input: { query: "unemployment rate" } },
  ],
};
