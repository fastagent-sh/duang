import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that gives the air quality now has in common: a place by its coordinates in,
// the US air quality index out. What a provider adds (each pollutant, pollen, the main pollutant)
// is named and shaped differently from one provider to the next, so it is not here.
export const airQualityCurrent: CapabilityDefinition = {
  name: "air.quality.current",
  meta: {
    title: "Get the air quality now",
    topics: ["weather"],
    subject: "weather",
    summary: "The US air quality index at a place now.",
    description:
      "Asks the providers that serve it, one after another, for the air quality now at the place with these coordinates (`latitude` and `longitude` in degrees). Returns `aqi_us`, the US EPA air quality index (0 to 500, where 50 or less is good), and `observed_at`. A place that a provider has no reading for is not an error: the next is asked.",
    notes: [
      "A provider that measures at stations gives the reading of the nearest one; one that models the air gives a value for the place itself.",
      "Other indexes (European, Chinese) differ from the US one and are left to a provider's own answer.",
    ],
  },
  input: {
    type: "object",
    properties: {
      latitude: { type: "number", minimum: -90, maximum: 90 },
      longitude: { type: "number", minimum: -180, maximum: 180 },
    },
    required: ["latitude", "longitude"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      aqi_us: { type: "number" },
      observed_at: { type: "string" },
    },
    required: ["aqi_us"],
  },
  examples: [
    { input: { latitude: 52.52, longitude: 13.41 } },
    { input: { latitude: 28.61, longitude: 77.21 } },
  ],
};
