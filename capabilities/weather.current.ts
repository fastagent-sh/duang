import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that gives the weather now has in common: a place by its coordinates in, the
// temperature, the humidity and the wind out. What a provider adds (the pressure, the sky, a
// forecast) is named and shaped differently from one provider to the next, so it is not here.
export const weatherCurrent: CapabilityDefinition = {
  name: "weather.current",
  meta: {
    title: "Get the weather now",
    topics: ["weather"],
    subject: "weather",
    summary: "The temperature, humidity and wind at a place now.",
    description:
      "Asks the providers that serve it, one after another, for the weather now at the place with these coordinates (`latitude` and `longitude` in degrees). Returns `temperature_c` in degrees Celsius, `humidity_percent` and `wind_speed_kmh` where the provider has them, and `observed_at`. A place that a provider has no weather for is not an error: the next is asked.",
    notes: [
      "A provider that measures at stations gives the weather of the one nearest to the place, which may be in another town.",
      "To find the coordinates of a place by its name, use a provider's geocoding.",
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
      temperature_c: { type: "number" },
      humidity_percent: { type: "number" },
      wind_speed_kmh: { type: "number" },
      observed_at: { type: "string" },
    },
    required: ["temperature_c"],
  },
  examples: [
    { input: { latitude: 52.52, longitude: 13.41 } },
    { input: { latitude: 40.71, longitude: -74.01 } },
  ],
};
