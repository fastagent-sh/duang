import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that gives past weather has in common: a place by its coordinates and a date
// span in, and daily high/low temperatures and precipitation out. Hourly series and model-specific
// variables are named and shaped differently from one provider to the next, so they are not here.
export const weatherHistory: CapabilityDefinition = {
  name: "weather.history",
  meta: {
    title: "Get past weather",
    topics: ["weather"],
    subject: "weather",
    summary:
      "Daily high and low temperature and precipitation at a place between two dates.",
    description:
      "Asks the providers that serve it, one after another, for daily past weather at the place with these coordinates (`latitude` and `longitude` in degrees), from `start_date` to `end_date` (`YYYY-MM-DD`, inclusive). Returns `days`, each with `date`, plus `temperature_max_c`, `temperature_min_c` (in degrees Celsius) and `precipitation_mm` (in millimetres) where the provider has them. A place or span that a provider has no archive for is not an error: the next is asked.",
    notes: [
      "Reanalysis archives lag the present by a few days, so the most recent days may have no values.",
      "To find the coordinates of a place by its name, use a provider's geocoding.",
    ],
  },
  input: {
    type: "object",
    properties: {
      latitude: { type: "number", minimum: -90, maximum: 90 },
      longitude: { type: "number", minimum: -180, maximum: 180 },
      start_date: { type: "string", format: "date" },
      end_date: { type: "string", format: "date" },
    },
    required: ["latitude", "longitude", "start_date", "end_date"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      days: {
        type: "array",
        items: {
          type: "object",
          properties: {
            date: { type: "string" },
            temperature_max_c: { type: "number" },
            temperature_min_c: { type: "number" },
            precipitation_mm: { type: "number" },
          },
          required: ["date"],
        },
      },
    },
    required: ["days"],
  },
  examples: [
    {
      input: {
        latitude: 52.52,
        longitude: 13.41,
        start_date: "2024-01-01",
        end_date: "2024-01-03",
      },
    },
    {
      input: {
        latitude: 40.71,
        longitude: -74.01,
        start_date: "2024-07-01",
        end_date: "2024-07-07",
      },
    },
  ],
};
