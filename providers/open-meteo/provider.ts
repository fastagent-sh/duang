import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { serving } from "../serve";
import forecastFixture from "./fixtures/forecast.json" with { type: "json" };
import geocodeFixture from "./fixtures/geocode.json" with { type: "json" };
import historyFixture from "./fixtures/history.json" with { type: "json" };
import { logo } from "./logo";
// Open-Meteo gives weather forecasts, past weather and places by name, with no key. Each of its
// three services has its own address, and every operation here is `anonymous` and free.
//
// Checked against recorded responses (fixtures/, recorded with record.ts). A request that
// Open-Meteo does not accept (a latitude of 999, an unknown variable) is a 400 with
// `{"error": true, "reason": "..."}`. A search for a place that does not exist is a 200 with no
// `results` at all, which is the miss.
//
// The free service is for non-commercial use. A team that uses it for a product it sells needs
// Open-Meteo's commercial plan, which has its own address and a key and is not served here.
import { elevation, geocodeGet, services } from "./more";
import { SERVES } from "./serves";
import {
  ARCHIVE,
  cell_selection,
  FORECAST,
  GEOCODING,
  latitude,
  longitude,
  meta,
  models,
  series,
  timeformat,
  timezone,
  units,
  variables,
  variablesNote,
} from "./shared";

const forecast: OperationDefinition = {
  name: "forecast",
  meta: meta(
    "The weather forecast for a place, for up to 16 days.",
    `Returns the weather at a latitude and longitude: what it is now (\`current\`), hour by hour (\`hourly\`) and day by day (\`daily\`), for the variables asked for in each. Ask for at least one of the three, or the answer has no weather in it. Each comes with a \`..._units\` object that says what its values are in. \`timezone\` is an IANA name such as \`Europe/Berlin\`, or \`auto\` for the place's own; without it times are in GMT. ${variablesNote} To find a place's latitude and longitude from its name, use \`geocode\`.`,
    [
      "The coordinates in the answer are of the weather model's grid cell near the place, so they can differ a little from the ones asked for.",
      "`models` picks the weather models, names joined by commas (`icon_seamless`, `ecmwf_ifs025`, `gfs_seamless`); `minutely_15` is 15-minute data, which is real only for central Europe and North America; `start_date` with `end_date` asks a span of dates in place of days.",
    ],
  ),
  examples: [
    {
      input: {
        query: {
          latitude: 52.52,
          longitude: 13.41,
          current: "temperature_2m,wind_speed_10m",
          daily: "temperature_2m_max,temperature_2m_min",
          forecast_days: 3,
          timezone: "auto",
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      latitude,
      longitude,
      current: variables,
      hourly: variables,
      daily: variables,
      minutely_15: variables,
      timezone,
      forecast_days: { type: "integer", minimum: 1, maximum: 16 },
      past_days: { type: "integer", minimum: 0, maximum: 92 },
      forecast_hours: { type: "integer", minimum: 1, maximum: 384 },
      past_hours: { type: "integer", minimum: 1, maximum: 2208 },
      forecast_minutely_15: { type: "integer", minimum: 1, maximum: 1536 },
      start_date: { type: "string", format: "date" },
      end_date: { type: "string", format: "date" },
      models,
      cell_selection,
      timeformat,
      ...units,
    },
    required: ["latitude", "longitude"],
  }),
  output: series,
  request: {
    baseUrl: FORECAST,
    method: "GET",
    path: "/v1/forecast",
  },
};

const history: OperationDefinition = {
  name: "history",
  meta: meta(
    "The weather that was at a place, on the days between two dates, from 1940.",
    `Returns past weather at a latitude and longitude, from \`start_date\` to \`end_date\` (both \`YYYY-MM-DD\`, the end not before the start), hour by hour (\`hourly\`) and day by day (\`daily\`). A \`daily\` variable needs a \`timezone\`, an IANA name or \`auto\`. ${variablesNote}`,
    [
      "The archive is a reanalysis that lags the present by a few days, so the last days before today may be empty. For recent days use `forecast` with `past_days`.",
    ],
  ),
  examples: [
    {
      input: {
        query: {
          latitude: 52.52,
          longitude: 13.41,
          start_date: "2024-01-01",
          end_date: "2024-01-03",
          daily: "temperature_2m_max,precipitation_sum",
          timezone: "UTC",
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      latitude,
      longitude,
      start_date: { type: "string", format: "date" },
      end_date: { type: "string", format: "date" },
      hourly: variables,
      daily: variables,
      timezone,
      ...units,
    },
    required: ["latitude", "longitude", "start_date", "end_date"],
  }),
  output: series,
  request: {
    baseUrl: ARCHIVE,
    method: "GET",
    path: "/v1/archive",
  },
};

const geocode: OperationDefinition = {
  name: "geocode",
  meta: meta(
    "Places that match a name, with their latitude, longitude and time zone.",
    "Returns up to `count` places, best match first, each with its `name`, `latitude`, `longitude`, `elevation`, `country`, `admin1` (the region), `timezone` and `population`. Give the name of a place alone (`Berlin`), not an address. `language` is the language of the names that come back. A name that matches no place is not an error: the call ends with no result.",
  ),
  examples: [
    { input: { query: { name: "Berlin", count: 3 } } },
    { input: { query: { name: "Zürich", language: "de" } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      name: { type: "string", minLength: 2, maxLength: 100 },
      count: { type: "integer", minimum: 1, maximum: 100 },
      language: { type: "string", pattern: "^[a-z]{2}$" },
      countryCode: { type: "string", pattern: "^[A-Z]{2}$" },
    },
    required: ["name"],
  }),
  // A name with no match is a 200 whose body has no `results`.
  noResult: {
    when: ({ response }) =>
      response.status === 200 && at(response.body, "results") === undefined,
  },
  output: {
    type: "object",
    properties: {
      results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            latitude: { type: "number" },
            longitude: { type: "number" },
          },
          required: ["name", "latitude", "longitude"],
        },
      },
    },
    required: ["results"],
  },
  request: {
    baseUrl: GEOCODING,
    method: "GET",
    path: "/v1/search",
  },
};

const base: ProviderDefinition = {
  name: "open-meteo",
  meta: {
    title: "Open-Meteo",
    topics: ["weather"],
    kind: "data",
    logo,
    summary: "Weather forecasts and history for any place, read with no key.",
    homepage: "https://open-meteo.com",
    documentation: "https://open-meteo.com/en/docs",
    ask: [
      {
        say: "What will the weather be in Berlin over the next three days?",
        operation: "forecast",
        sample: sampleOf(forecastFixture),
        reply:
          "## Berlin 3-day forecast (`Europe/Berlin`)\n\n| Date | Low | High |\n|---|---|---|\n| **2026-11-11** | 2.0 °C | 5.3 °C |\n| **2026-11-12** | 3.3 °C | 7.0 °C |\n| **2026-11-13** | 2.5 °C | 7.5 °C |\n\nTemperatures stay cool and dry-season typical, warming slightly from 5.3 °C to 7.5 °C by Friday. Want me to pull hourly wind or precipitation?",
      },
      {
        say: "What were the coordinates and time zone of Zürich?",
        operation: "geocode",
        sample: sampleOf(geocodeFixture),
        reply:
          "Top matching locations:\n\n| City | Country | Coordinates | Elevation | Time zone | Population |\n|---|---|---|---|---|---|\n| **Berlin** | Germany | `52.5244, 13.4105` | 74 m | `Europe/Berlin` | 3,426,354 |\n| **Berlin** | United States (NH) | `44.4687, -71.1851` | 311 m | `America/New_York` | 9,367 |\n\nLet me know if you want the forecast for one of these coordinates.",
      },
      {
        say: "How hot was it in Berlin on the first days of January 2024?",
        operation: "history",
        sample: sampleOf(historyFixture),
        reply:
          "## Berlin weather · Jan 1–3, 2024\n\n| Date | Max temp | Precipitation |\n|---|---|---|\n| **2024-01-01** | 7.5 °C | 1.9 mm |\n| **2024-01-02** | 8.1 °C | 10.2 mm |\n| **2024-01-03** | 10.6 °C | 9.3 mm |\n\nIt was mild for early January, warming from 7.5 °C to 10.6 °C with steady rain on January 2 and 3.",
      },
    ],
    limits: [
      "Its free service is for non-commercial use; a product that sells the weather needs Open-Meteo's own commercial plan.",
    ],
  },
  hosts: [
    FORECAST,
    ARCHIVE,
    GEOCODING,
    "https://historical-forecast-api.open-meteo.com",
    "https://previous-runs-api.open-meteo.com",
    "https://single-runs-api.open-meteo.com",
    "https://ensemble-api.open-meteo.com",
    "https://seasonal-api.open-meteo.com",
    "https://climate-api.open-meteo.com",
    "https://marine-api.open-meteo.com",
    "https://air-quality-api.open-meteo.com",
    "https://flood-api.open-meteo.com",
    "https://satellite-api.open-meteo.com",
  ],
  headers: { Accept: "application/json" },
  anonymous: true,
  operations: [forecast, history, geocode, ...services, elevation, geocodeGet],
};

export const openMeteo: ProviderDefinition = {
  ...base,
  operations: serving(base.operations, SERVES),
};
