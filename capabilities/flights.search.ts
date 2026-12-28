import type { CapabilityDefinition } from "@duang-ai/engine/definition";

export const flightsSearch: CapabilityDefinition = {
  name: "flights.search",
  meta: {
    title: "Search Google Flights itineraries and prices",
    topics: ["web"],
    subject: "google-flights",
    summary:
      "Search live flight options, airlines, durations, layovers, and ticket prices between two airports on Google Flights.",
    description:
      "Searches Google Flights for itineraries from `departure_id` to `arrival_id` (3-letter IATA airport codes, e.g. `SFO`, `JFK`) on `outbound_date` (`YYYY-MM-DD`), with optional `return_date` for round-trip searches, `currency` (e.g. `USD`), and `stops` filter. Returns `flights` (combining best and other itineraries) with airline, flight numbers, departure/arrival timestamps, total duration in minutes, stop count, and price, plus `price_insights` when Google Flights reports typical price range.",
  },
  input: {
    type: "object",
    properties: {
      departure_id: {
        type: "string",
        minLength: 3,
        maxLength: 10,
      },
      arrival_id: {
        type: "string",
        minLength: 3,
        maxLength: 10,
      },
      outbound_date: {
        type: "string",
        pattern: "^\\d{4}-\\d{2}-\\d{2}$",
      },
      return_date: {
        type: "string",
        pattern: "^\\d{4}-\\d{2}-\\d{2}$",
      },
      currency: {
        type: "string",
        minLength: 3,
        maxLength: 3,
      },
      adults: {
        type: "integer",
        minimum: 1,
        maximum: 9,
      },
      travel_class: {
        type: "string",
        enum: ["economy", "premium_economy", "business", "first"],
      },
      stops: {
        type: "string",
        enum: ["any", "nonstop", "one_or_fewer", "two_or_fewer"],
      },
    },
    required: ["departure_id", "arrival_id", "outbound_date"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      currency: { type: "string" },
      lowest_price: { type: "number" },
      price_level: { type: "string" },
      flights: {
        type: "array",
        items: {
          type: "object",
          properties: {
            price: { type: "number" },
            total_duration_min: { type: "integer" },
            stops: { type: "integer" },
            trip_type: { type: "string" },
            airlines: { type: "array", items: { type: "string" } },
            flight_numbers: { type: "array", items: { type: "string" } },
            departure_airport: { type: "string" },
            departure_time: { type: "string" },
            arrival_airport: { type: "string" },
            arrival_time: { type: "string" },
            travel_class: { type: "string" },
            carbon_kg: { type: "number" },
            is_best: { type: "boolean" },
          },
          required: ["departure_airport", "arrival_airport"],
        },
      },
    },
    required: ["flights"],
  },
  examples: [
    {
      input: {
        departure_id: "SFO",
        arrival_id: "JFK",
        outbound_date: "2027-01-08",
        currency: "USD",
      },
    },
  ],
};
