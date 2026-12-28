import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that reads macroeconomic series observations has in common: a series ID and
// optional date window/limit in, and dated numeric observations out.
export const economySeriesObservations: CapabilityDefinition = {
  name: "economy.series.observations",
  meta: {
    title: "Get macroeconomic series observations",
    topics: ["economy"],
    subject: "economy",
    summary:
      "Fetch dated numeric observations for a macroeconomic indicator series ID (such as UNRATE or CPIAUCSL).",
    description:
      "Asks the providers that serve it, one after another, for the latest numeric observations of the macroeconomic series `series_id` (such as `UNRATE`, `CPIAUCSL`, or `DFF`), optionally bounded by `start_date` and `end_date` (`YYYY-MM-DD`), up to `limit` points (24 unless another is given, newest first). Returns `observations`, each with `date` and numeric `value`. Missing data points (`.`) are omitted.",
    notes: [
      "Use `economy.series.search` first if you do not know the series ID.",
    ],
  },
  input: {
    type: "object",
    properties: {
      series_id: { type: "string", pattern: "^[A-Za-z0-9_.-]{1,50}$" },
      start_date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
      end_date: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
      limit: { type: "integer", minimum: 1, maximum: 500 },
    },
    required: ["series_id"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      series_id: { type: "string" },
      observations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            date: { type: "string" },
            value: { type: "number" },
          },
          required: ["date", "value"],
        },
      },
    },
    required: ["observations"],
  },
  examples: [
    { input: { series_id: "UNRATE", limit: 12 } },
    { input: { series_id: "CPIAUCSL", start_date: "2024-01-01" } },
  ],
};
