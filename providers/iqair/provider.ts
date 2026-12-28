import {
  type Answered,
  at,
  type OperationDefinition,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { serving } from "../serve";
import getCityFixture from "./fixtures/get-city.json" with { type: "json" };
import getNearestCityFixture from "./fixtures/get-nearest-city.json" with {
  type: "json",
};
import listCitiesFixture from "./fixtures/list-cities.json" with {
  type: "json",
};
import { logo } from "./logo";
import { SERVES } from "./serves";

// IQAir's AirVisual API provides real-time air quality (US and Chinese AQI + main pollutant) and
// weather for cities and monitoring stations worldwide. Five city-level read operations available
// on every plan (including the free Community tier) are metered and sold per successful call:
// `list-countries`, `list-states`, `list-cities`, `get-city`, and `get-nearest-city`.
// Station-level (`list-stations`, `get-station`, `get-nearest-station`) and city ranking
// (`get-city-ranking`) endpoints require paid Startup/Enterprise plans and remain unmetered (BYOK).
//
// Checked against recorded responses (fixtures/, recorded with record.ts): an unknown key answers
// HTTP 403 (`Forbidden`) or HTTP 400 (`incorrect_api_key`), both mapped to `credential_refused`.
// A higher-tier endpoint on a Community key answers HTTP 400 with a message starting with
// `permission_denied`, mapped to `provider_rejected`.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  const message = at(response.body, "data", "message");
  if (message === "incorrect_api_key" || message === "api_key_expired")
    return "credential_refused";
  if (message === "call_limit_reached" || message === "too_many_requests")
    return "rate_limited";
  if (
    message === "feature_not_available" ||
    (typeof message === "string" && message.startsWith("permission_denied"))
  )
    return "provider_rejected";
  // An unknown key is a 403 with this message, on the lists that every plan has.
  if (response.status === 403) return "credential_refused";
  return undefined;
};

const CITY_OPERATIONS = new Set([
  "list-countries",
  "list-states",
  "list-cities",
  "get-city",
  "get-nearest-city",
]);

const CALL_USAGE: UsageDefinition = {
  meters: {
    calls: {
      estimate: () => 1,
      count: ({ response }: Answered) =>
        response.status >= 200 &&
        response.status < 300 &&
        at(response.body, "status") === "success"
          ? 1
          : 0,
    },
  },
};

function metered(operation: OperationDefinition): OperationDefinition {
  return CITY_OPERATIONS.has(operation.name)
    ? { ...operation, usage: CALL_USAGE }
    : operation;
}

const NAME = { type: "string", minLength: 1 } as const;
const COORDINATES = {
  lat: { type: "number", minimum: -90, maximum: 90 },
  lon: { type: "number", minimum: -180, maximum: 180 },
} as const;
const PLACE = {
  city: NAME,
  state: NAME,
  country: NAME,
} as const;
const POINT = {
  type: "object",
  properties: {
    type: { type: "string" },
    coordinates: { type: "array", items: { type: "number" } },
  },
} as const;
const POLLUTION = {
  type: "object",
  properties: {
    ts: { type: "string" },
    aqius: { type: "number" },
    mainus: { type: "string" },
    aqicn: { type: "number" },
    maincn: { type: "string" },
  },
} as const;
const WEATHER = {
  type: "object",
  properties: {
    ts: { type: "string" },
    tp: { type: "number" },
    pr: { type: "number" },
    hu: { type: "number" },
    ws: { type: "number" },
    wd: { type: "number" },
    ic: { type: "string" },
    heatIndex: { type: "number" },
  },
} as const;
const READING = {
  type: "object",
  properties: {
    status: { type: "string" },
    data: {
      type: "object",
      properties: {
        name: { type: "string" },
        city: { type: "string" },
        state: { type: "string" },
        country: { type: "string" },
        location: POINT,
        units: { type: "object" },
        current: {
          type: "object",
          properties: { pollution: POLLUTION, weather: WEATHER },
        },
      },
    },
  },
  required: ["status", "data"],
} as const;

/** A list of the names that the other operations ask for, in objects of one field. */
const NAMES = (field: string) =>
  ({
    type: "object",
    properties: {
      status: { type: "string" },
      data: {
        type: "array",
        items: { type: "object", properties: { [field]: { type: "string" } } },
      },
    },
    required: ["status", "data"],
  }) as const;

const base: ProviderDefinition = {
  name: "iqair",
  meta: {
    title: "IQAir",
    topics: ["weather"],
    kind: "data",
    logo,
    summary:
      "Air quality index and main pollutant, with the weather, for cities and monitoring stations worldwide, and a ranking of cities.",
    homepage: "https://www.iqair.com",
    documentation: "https://api-docs.iqair.com",
    ask: [
      {
        say: "How is the air quality and weather in Los Angeles right now?",
        operation: "get-city",
        sample: sampleOf(getCityFixture),
        reply:
          "## Air quality & weather: Los Angeles, California\n\n| Metric | Reading |\n|---|---|\n| **US AQI** | **20** (Good · main pollutant `p2` / PM2.5) |\n| **China AQI** | **13** (main pollutant `p1` / PM10) |\n| **Temperature** | **15 °C** (heat index 15 °C) |\n| **Humidity & pressure** | **59%** · 1,009 hPa |\n| **Wind** | 2.5 m/s from 307° (NW) |\n\nAir quality in Los Angeles is **Good** (US AQI 20).\n\nWant me to check another city or look up the nearest monitoring city by coordinates?",
      },
      {
        say: "What is the air quality near Tokyo (35.6762, 139.6503)?",
        operation: "get-nearest-city",
        sample: sampleOf(getNearestCityFixture),
        reply:
          "## Nearest city reading: Sasazuka, Tokyo\n\n| Metric | Reading |\n|---|---|\n| **US AQI** | **56** (Moderate · main pollutant `p2` / PM2.5) |\n| **China AQI** | **17** (main pollutant `p2` / PM2.5) |\n| **Temperature** | **13 °C** (heat index 13 °C) |\n| **Humidity & pressure** | **26%** · 1,009 hPa |\n| **Wind** | 6.94 m/s from 281° (W) |\n\nAir quality near central Tokyo is **Moderate** (US AQI 56) with dry, breezy conditions.\n\nWant me to compare it with another city in Japan?",
      },
      {
        say: "Which California cities have active IQAir monitoring data?",
        operation: "list-cities",
        sample: sampleOf(listCitiesFixture),
        reply:
          '## Supported cities in California, USA (first 5)\n\n- **Acampo**\n- **Adelanto**\n- **Adin**\n- **Agoura Hills**\n- **Ahwahnee**\n\nPass any city name with `state: "California"` and `country: "USA"` into `get-city` for live AQI and weather readings.\n\nWhich city would you like me to check?',
      },
    ],
    limits: [
      "What an answer holds depends on the plan of the key: a free key has the cities, the stations need the Startup plan or above and the ranking the Enterprise plan; a plan without a feature is refused.",
      "A key is limited by the minute and the month by its plan, and more than 10 calls a second are refused.",
      "Stations are updated once an hour, and each has its own cycle.",
      "The city and the station are named in English, as the lists give them, and only places with an active station are listed. It cannot find the place nearest the caller by IP address.",
    ],
    keySource: {
      url: "https://www.iqair.com/dashboard/api",
      steps: [
        "Sign in to IQAir and open the API page of the dashboard.",
        "Create an API key; there is a free plan.",
      ],
    },
  },
  hosts: ["https://api.airvisual.com"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "query", name: "key", value: "{key}" }] },
  failure,
  operations: [
    {
      name: "list-countries",
      meta: {
        summary: "The countries that have a station, by their English names.",
        description:
          "Lists the countries that have an active station, each as `country`, the name that `list-states` and the other operations ask for.",
      },
      examples: [{ input: {} }],
      effect: "read",
      input: parameters({}),
      output: NAMES("country"),
      request: { method: "GET", path: "/v2/countries" },
    },
    {
      name: "list-states",
      meta: {
        summary: "The states of a country that have a station.",
        description:
          "Lists the states of `country` that have an active station, each as `state`, the name that `list-cities` and the other operations ask for.",
      },
      examples: [{ input: { query: { country: "USA" } } }],
      effect: "read",
      input: parameters({
        query: { country: NAME },
        required: ["country"],
      }),
      output: NAMES("state"),
      request: { method: "GET", path: "/v2/states" },
    },
    {
      name: "list-cities",
      meta: {
        summary: "The cities of a state that have a station.",
        description:
          "Lists the cities of `state` in `country` that have an active station, each as `city`, the name that `get-city` and the other operations ask for.",
      },
      examples: [{ input: { query: { country: "USA", state: "California" } } }],
      effect: "read",
      input: parameters({
        query: { country: NAME, state: NAME },
        required: ["country", "state"],
      }),
      output: NAMES("city"),
      request: { method: "GET", path: "/v2/cities" },
    },
    {
      name: "list-stations",
      meta: {
        summary: "The active monitoring stations of a city.",
        description:
          "Lists the active stations of `city`, each as `station` with its `location`; `get-station` asks for the name.",
      },
      examples: [
        {
          input: {
            query: { country: "USA", state: "California", city: "Los Angeles" },
          },
        },
      ],
      effect: "read",
      input: parameters({
        query: PLACE,
        required: ["country", "state", "city"],
      }),
      output: {
        type: "object",
        properties: {
          status: { type: "string" },
          data: {
            type: "array",
            items: {
              type: "object",
              properties: { station: { type: "string" }, location: POINT },
            },
          },
        },
        required: ["status", "data"],
      },
      request: { method: "GET", path: "/v2/stations" },
    },
    {
      name: "get-city",
      meta: {
        summary: "The air quality and the weather of a city.",
        description:
          "Returns the current air quality of `city`: `aqius` and `aqicn`, the index by the US and by the Chinese standard, and `mainus` and `maincn`, the main pollutant by each (`p2` is PM2.5, `p1` PM10, `o3` ozone, `n2` nitrogen dioxide, `s2` sulfur dioxide, `co` carbon monoxide), and the weather there: `tp` is the temperature in degrees Celsius, `pr` the pressure in hPa, `hu` the humidity in percent, `ws` the wind speed in meters a second and `wd` its direction in degrees. Which values come back depends on the key's plan.",
      },
      examples: [
        {
          input: {
            query: { country: "USA", state: "California", city: "Los Angeles" },
          },
        },
      ],
      effect: "read",
      input: parameters({
        query: PLACE,
        required: ["country", "state", "city"],
      }),
      output: READING,
      request: { method: "GET", path: "/v2/city" },
    },
    {
      name: "get-nearest-city",
      meta: {
        summary:
          "The air quality and the weather of the city nearest to coordinates.",
        description:
          "Returns the data of the nearest city that has a station to the point at `lat` and `lon`, as `get-city` does.",
      },
      examples: [{ input: { query: { lat: 34.05, lon: -118.24 } } }],
      effect: "read",
      input: parameters({
        query: COORDINATES,
        required: ["lat", "lon"],
      }),
      output: READING,
      request: { method: "GET", path: "/v2/nearest_city" },
    },
    {
      name: "get-station",
      meta: {
        summary: "The air quality and the weather at one monitoring station.",
        description:
          "Returns the current data of `station` in `city`, with the concentration of each pollutant (`conc`, in the `units` it names) and its index, besides what `get-city` gives. The plan of the key needs to include stations.",
      },
      examples: [
        {
          input: {
            query: {
              country: "South Korea",
              state: "Seoul",
              city: "Seoul",
              station: "Gangnam-gu",
            },
          },
        },
      ],
      effect: "read",
      input: parameters({
        query: { ...PLACE, station: NAME },
        required: ["country", "state", "city", "station"],
      }),
      output: READING,
      request: { method: "GET", path: "/v2/station" },
    },
    {
      name: "get-nearest-station",
      meta: {
        summary:
          "The air quality and the weather at the station nearest to coordinates.",
        description:
          "Returns the data of the nearest station to the point at `lat` and `lon`, as `get-station` does. The plan of the key needs to include stations.",
      },
      examples: [{ input: { query: { lat: 37.5, lon: 127.0 } } }],
      effect: "read",
      input: parameters({
        query: COORDINATES,
        required: ["lat", "lon"],
      }),
      output: READING,
      request: { method: "GET", path: "/v2/nearest_station" },
    },
    {
      name: "get-city-ranking",
      meta: {
        summary:
          "The major cities of the world, from the worst air to the best.",
        description:
          "Returns a list of major cities sorted by their current air quality index, from the highest, each with `current_aqi` (US standard) and `current_aqi_cn` (Chinese). `country` keeps the cities of one country. The plan of the key needs to include the ranking.",
      },
      examples: [{ input: {} }, { input: { query: { country: "USA" } } }],
      effect: "read",
      input: parameters({
        query: { country: NAME },
      }),
      output: {
        type: "object",
        properties: {
          status: { type: "string" },
          data: {
            type: "array",
            items: {
              type: "object",
              properties: {
                city: { type: "string" },
                state: { type: "string" },
                country: { type: "string" },
                ranking: {
                  type: "object",
                  properties: {
                    current_aqi: { type: "number" },
                    current_aqi_cn: { type: "number" },
                  },
                },
              },
            },
          },
        },
        required: ["status", "data"],
      },
      request: { method: "GET", path: "/v2/city_ranking" },
    },
  ],
};

export const iqair: ProviderDefinition = {
  ...base,
  operations: serving(base.operations, SERVES).map(metered),
};
