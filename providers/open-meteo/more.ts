import type {
  JsonSchema,
  OperationDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import {
  cell_selection,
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

// The rest of Open-Meteo's services, which are each at an address of their own and answer in the
// shape of `forecast`: a place's coordinates, and under `hourly`, `daily` or `current` a list for
// each variable asked for, with a `..._units` object that says what its values are in. Each is
// free and `anonymous`, as the first three are. What differs is which variables a service has and
// the few parameters it adds, so the operations are made of one table.
//
// Checked: each service was sent its example once, outside the repository, and answered with data;
// `elevation`, `geocode-get` and `air-quality` are recorded as fixtures (fixtures/).
const HISTORICAL_FORECAST = "https://historical-forecast-api.open-meteo.com";
const PREVIOUS_RUNS = "https://previous-runs-api.open-meteo.com";
const SINGLE_RUNS = "https://single-runs-api.open-meteo.com";
const ENSEMBLE = "https://ensemble-api.open-meteo.com";
const SEASONAL = "https://seasonal-api.open-meteo.com";
const CLIMATE = "https://climate-api.open-meteo.com";
const MARINE = "https://marine-api.open-meteo.com";
const AIR_QUALITY = "https://air-quality-api.open-meteo.com";
const FLOOD = "https://flood-api.open-meteo.com";
const SATELLITE = "https://satellite-api.open-meteo.com";
const ELEVATION = "https://api.open-meteo.com";
const GEOCODING = "https://geocoding-api.open-meteo.com";

const date = { type: "string", format: "date" } as const;
const days = (maximum: number, minimum = 1) =>
  ({ type: "integer", minimum, maximum }) as const;

/** The parameters of one service, by the name that Open-Meteo gives them. */
const PARAMETERS: Readonly<Record<string, JsonSchema>> = {
  latitude,
  longitude,
  current: variables,
  hourly: variables,
  daily: variables,
  minutely_15: variables,
  six_hourly: variables,
  timezone,
  forecast_days: days(16),
  past_days: days(92, 0),
  start_date: date,
  end_date: date,
  models,
  cell_selection,
  timeformat,
  ...units,
};

interface Spec {
  readonly name: string;
  readonly summary: string;
  readonly description: string;
  readonly notes?: string[];
  readonly base: string;
  readonly path: string;
  /** What the operation takes besides the place: names of `PARAMETERS`, and what is its own. */
  readonly takes: readonly string[];
  readonly own?: Readonly<Record<string, JsonSchema>>;
  readonly required: readonly string[];
  readonly example: Readonly<Record<string, string | number | boolean>>;
}

function weather(spec: Spec): OperationDefinition {
  const properties: Record<string, JsonSchema> = {
    latitude,
    longitude,
    ...Object.fromEntries(
      spec.takes.map((name) => [name, PARAMETERS[name] as JsonSchema]),
    ),
    ...spec.own,
  };
  return {
    name: spec.name,
    meta: meta(spec.summary, spec.description, spec.notes),
    examples: [{ input: { query: { ...spec.example } } }],
    effect: "read",
    anonymous: true,
    input: parameters({
      query: properties,
      required: ["latitude", "longitude", ...spec.required],
    }),
    output: series,
    request: {
      baseUrl: spec.base,
      method: "GET",
      path: spec.path,
    },
  };
}

const LOCATION = ["timezone", "cell_selection", "timeformat"] as const;
const UNITS = [
  "temperature_unit",
  "wind_speed_unit",
  "precipitation_unit",
] as const;
const NOTE_GRID =
  "The coordinates in the answer are of the grid cell near the place, so they can differ a little from the ones asked for.";

export const services: readonly OperationDefinition[] = [
  weather({
    name: "historical-forecast",
    summary:
      "What the weather models forecast on past days, as they forecast it then.",
    description: `Returns the forecasts that the weather models made for a past span, from \`start_date\` to \`end_date\` (both \`YYYY-MM-DD\`), hour by hour (\`hourly\`), day by day (\`daily\`) and in 15-minute steps (\`minutely_15\`). It is the model's forecast of the day, which can differ from the reanalysis that \`history\` gives, and is how a forecast is checked against what happened. \`models\` picks the models. ${variablesNote}`,
    notes: [NOTE_GRID],
    base: HISTORICAL_FORECAST,
    path: "/v1/forecast",
    takes: [
      "start_date",
      "end_date",
      "hourly",
      "daily",
      "minutely_15",
      "models",
      ...LOCATION,
      ...UNITS,
    ],
    required: ["start_date", "end_date"],
    example: {
      latitude: 52.52,
      longitude: 13.41,
      start_date: "2025-01-01",
      end_date: "2025-01-03",
      hourly: "temperature_2m",
    },
  }),
  weather({
    name: "previous-runs",
    summary:
      "What the weather models forecast for a time, one to several days before it.",
    description: `Returns hour by hour (\`hourly\`) and day by day (\`daily\`) the forecast of a variable as the model made it 1 to 7 days earlier, beside the latest: ask for \`temperature_2m\` and \`temperature_2m_previous_day1\` (and \`..._previous_day2\` and on) together, and the difference is how far the forecast was off. \`past_days\` is how far back, up to 92, and \`forecast_days\` how far ahead. \`models\` picks the models. ${variablesNote}`,
    notes: [NOTE_GRID],
    base: PREVIOUS_RUNS,
    path: "/v1/forecast",
    takes: [
      "hourly",
      "daily",
      "past_days",
      "forecast_days",
      "models",
      ...LOCATION,
      ...UNITS,
    ],
    required: [],
    example: {
      latitude: 52.52,
      longitude: 13.41,
      hourly: "temperature_2m,temperature_2m_previous_day1",
      past_days: 1,
      forecast_days: 1,
    },
  }),
  weather({
    name: "single-run",
    summary: "The forecast of one run of one weather model.",
    description: `Returns the forecast of the run of \`models\` that started at \`run\` (\`YYYY-MM-DDTHH:MM\`, in UTC), hour by hour (\`hourly\`) and day by day (\`daily\`). Open-Meteo keeps a model's recent runs, and a run it does not have is a 400 that names the model and the run. ${variablesNote}`,
    notes: [NOTE_GRID],
    base: SINGLE_RUNS,
    path: "/v1/forecast",
    takes: [
      "hourly",
      "daily",
      "forecast_days",
      "models",
      ...LOCATION,
      ...UNITS,
    ],
    own: {
      run: {
        type: "string",
        pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$",
      },
    },
    required: ["run", "models"],
    example: {
      latitude: 52.52,
      longitude: 13.41,
      hourly: "temperature_2m",
      run: "2026-11-11T00:00",
      models: "ecmwf_ifs025",
      forecast_days: 1,
    },
  }),
  weather({
    name: "ensemble",
    summary:
      "The forecast of every member of a weather model ensemble, for how sure it is.",
    description: `Returns hour by hour (\`hourly\`) and day by day (\`daily\`) the forecast of each member of an ensemble: a variable comes as \`temperature_2m\` (the control run) and \`temperature_2m_member01\`, \`..._member02\` and on, whose spread is the uncertainty. \`models\` is the ensemble (\`icon_seamless\`, \`gfs_seamless\`, \`ecmwf_ifs025\`, \`gem_global\`). \`forecast_days\` is how far ahead, up to 35, and \`past_days\` how far back. ${variablesNote}`,
    notes: [NOTE_GRID],
    base: ENSEMBLE,
    path: "/v1/ensemble",
    takes: [
      "hourly",
      "daily",
      "past_days",
      "forecast_days",
      "models",
      ...LOCATION,
      ...UNITS,
    ],
    required: ["models"],
    example: {
      latitude: 52.52,
      longitude: 13.41,
      hourly: "temperature_2m",
      models: "icon_seamless",
      forecast_days: 1,
    },
  }),
  weather({
    name: "seasonal",
    summary: "A seasonal forecast, up to 9 months ahead, by ensemble member.",
    description: `Returns the long-range forecast of the seasonal model (ECMWF SEAS5 and others), every six hours (\`six_hourly\`) and day by day (\`daily\`), for each member of the ensemble: a variable comes as \`temperature_2m_mean\` and \`temperature_2m_mean_member01\` and on. It is meant to be read as a trend, such as a warmer month than usual, and not as the weather of a day. \`forecast_days\` is up to 274 and \`past_days\` up to 92. ${variablesNote}`,
    notes: [NOTE_GRID],
    base: SEASONAL,
    path: "/v1/seasonal",
    takes: [
      "six_hourly",
      "daily",
      "past_days",
      "forecast_days",
      ...LOCATION,
      ...UNITS,
    ],
    own: { forecast_days: days(274) },
    required: [],
    example: {
      latitude: 52.52,
      longitude: 13.41,
      daily: "temperature_2m_mean",
      forecast_days: 30,
    },
  }),
  weather({
    name: "climate",
    summary: "Projected climate for the years to 2050, by climate model.",
    description: `Returns day by day (\`daily\`) the climate that climate models project for a span of dates between 1950 and 2050, from \`start_date\` to \`end_date\` (\`YYYY-MM-DD\`). \`models\` are the climate models, joined by commas (\`CMCC_CM2_VHR4\`, \`FGOALS_f3_H\`, \`HiRAM_SIT_HR\`, \`MRI_AGCM3_2_S\`, \`EC_Earth3P_HR\`, \`MPI_ESM1_2_XR\`, \`NICAM16_8S\`): each gives its own projection, and one model alone is not a forecast. \`daily\` variables include \`temperature_2m_max\`, \`temperature_2m_min\`, \`temperature_2m_mean\`, \`precipitation_sum\`, \`rain_sum\`, \`snowfall_sum\`, \`wind_speed_10m_max\` and \`shortwave_radiation_sum\`.`,
    notes: [NOTE_GRID],
    base: CLIMATE,
    path: "/v1/climate",
    takes: [
      "start_date",
      "end_date",
      "daily",
      "models",
      "cell_selection",
      ...UNITS,
    ],
    required: ["start_date", "end_date", "daily"],
    example: {
      latitude: 52.52,
      longitude: 13.41,
      start_date: "2030-01-01",
      end_date: "2030-01-03",
      daily: "temperature_2m_max",
      models: "EC_Earth3P_HR",
    },
  }),
  weather({
    name: "marine",
    summary: "Wave, swell and sea conditions at a point on the sea.",
    description: `Returns the sea state at a latitude and longitude: now (\`current\`), hour by hour (\`hourly\`) and day by day (\`daily\`). Variables include \`wave_height\`, \`wave_direction\`, \`wave_period\`, \`wind_wave_height\`, \`swell_wave_height\`, \`swell_wave_period\`, \`ocean_current_velocity\` and \`sea_surface_temperature\`, and \`wave_height_max\` and \`wave_direction_dominant\` for \`daily\`. A point on land has no marine data, and \`cell_selection\` \`sea\` moves a coastal point to the nearest sea cell. \`forecast_days\` is up to 16 and \`past_days\` up to 92.`,
    notes: [NOTE_GRID],
    base: MARINE,
    path: "/v1/marine",
    takes: [
      "current",
      "hourly",
      "daily",
      "past_days",
      "forecast_days",
      ...LOCATION,
    ],
    own: {
      length_unit: { enum: ["metric", "imperial"] },
      wind_speed_unit: units.wind_speed_unit,
    },
    required: [],
    example: {
      latitude: 54.5,
      longitude: 8,
      hourly: "wave_height",
      forecast_days: 1,
    },
  }),
  weather({
    name: "air-quality",
    summary: "Air quality and pollen at a point, now and for days ahead.",
    description: `Returns the air quality at a latitude and longitude: now (\`current\`) and hour by hour (\`hourly\`). Variables include \`pm10\`, \`pm2_5\`, \`carbon_monoxide\`, \`nitrogen_dioxide\`, \`sulphur_dioxide\`, \`ozone\`, \`dust\`, \`uv_index\`, \`european_aqi\`, \`us_aqi\` and, for Europe, the pollen of \`alder_pollen\`, \`birch_pollen\`, \`grass_pollen\`, \`mugwort_pollen\`, \`olive_pollen\` and \`ragweed_pollen\`. \`domains\` is \`auto\` (the best for the place), \`cams_europe\` or \`cams_global\`. \`forecast_days\` is up to 7 and \`past_days\` up to 92; \`start_date\` with \`end_date\` asks for a span.`,
    notes: [NOTE_GRID],
    base: AIR_QUALITY,
    path: "/v1/air-quality",
    takes: [
      "current",
      "hourly",
      "past_days",
      "forecast_days",
      "start_date",
      "end_date",
      ...LOCATION,
    ],
    own: {
      domains: { enum: ["auto", "cams_europe", "cams_global"] },
      forecast_days: days(7),
    },
    required: [],
    example: {
      latitude: 52.52,
      longitude: 13.41,
      hourly: "pm10,pm2_5",
      forecast_days: 1,
    },
  }),
  weather({
    name: "flood",
    summary: "The discharge of the river at a point, now and for months ahead.",
    description: `Returns day by day (\`daily\`) the discharge of the river nearest the point, in cubic metres a second, from a river model: \`river_discharge\`, and \`river_discharge_mean\`, \`river_discharge_median\`, \`river_discharge_max\`, \`river_discharge_min\`, \`river_discharge_p25\` and \`river_discharge_p75\` of the ensemble. \`ensemble\` also gives each member. \`forecast_days\` is up to 210 and \`past_days\` up to 92; \`start_date\` with \`end_date\` asks for a span back to 1984. The model has cells of about 5 km, so a small river is not told apart from a large one near it.`,
    notes: [NOTE_GRID],
    base: FLOOD,
    path: "/v1/flood",
    takes: [
      "daily",
      "past_days",
      "forecast_days",
      "start_date",
      "end_date",
      "cell_selection",
      "timeformat",
    ],
    own: { ensemble: { type: "boolean" }, forecast_days: days(210) },
    required: ["daily"],
    example: {
      latitude: 52.52,
      longitude: 13.41,
      daily: "river_discharge",
      forecast_days: 3,
    },
  }),
  weather({
    name: "satellite-radiation",
    summary:
      "The sun's radiation at a point, as satellites measured it, from 1983.",
    description: `Returns hour by hour (\`hourly\`) the radiation that satellites measured, for the span from \`start_date\` to \`end_date\` (\`YYYY-MM-DD\`): \`shortwave_radiation\`, \`direct_radiation\`, \`diffuse_radiation\`, \`direct_normal_irradiance\`, \`global_tilted_irradiance\` (with \`tilt\` and \`azimuth\`) and \`terrestrial_radiation\`, in watts a square metre. It is what a solar plant is sized from. The most recent days are not in it yet.`,
    notes: [NOTE_GRID],
    base: SATELLITE,
    path: "/v1/archive",
    takes: ["start_date", "end_date", "hourly", "models", ...LOCATION],
    own: {
      tilt: { type: "number", minimum: 0, maximum: 90 },
      azimuth: { type: "number", minimum: -180, maximum: 180 },
    },
    required: ["start_date", "end_date", "hourly"],
    example: {
      latitude: 52.52,
      longitude: 13.41,
      start_date: "2025-06-01",
      end_date: "2025-06-02",
      hourly: "shortwave_radiation",
    },
  }),
];

const coordinate = (maximum: number) =>
  ({
    type: "string",
    pattern: "^-?[0-9]+(\\.[0-9]+)?(,-?[0-9]+(\\.[0-9]+)?){0,99}$",
    description: `Up to 100 numbers joined by commas, each from -${maximum} to ${maximum}.`,
  }) as const;

export const elevation: OperationDefinition = {
  name: "elevation",
  meta: meta(
    "The height above sea level of up to 100 points.",
    "Returns `elevation`, a list with the height in metres of each point asked for, in the order given. `latitude` and `longitude` are lists of numbers joined by commas, of the same length. The heights come from a 90 m terrain model, so they are of the cell and not of the exact spot; the sea is 0.",
  ),
  examples: [
    { input: { query: { latitude: "52.52,48.85", longitude: "13.41,2.35" } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: { latitude: coordinate(90), longitude: coordinate(180) },
    required: ["latitude", "longitude"],
  }),
  output: {
    type: "object",
    properties: { elevation: { type: "array", items: { type: "number" } } },
    required: ["elevation"],
  },
  request: {
    baseUrl: ELEVATION,
    method: "GET",
    path: "/v1/elevation",
  },
};

export const geocodeGet: OperationDefinition = {
  name: "geocode-get",
  meta: meta(
    "One place by its GeoNames id.",
    "Returns the place with this GeoNames `id`: its `name`, `latitude`, `longitude`, `elevation`, `feature_code`, `country`, `admin1` to `admin4` (the regions it is in), `timezone`, `population` and `postcodes`. The ids are in the answers of `geocode`. An id that is not a number is a 400.",
  ),
  examples: [{ input: { query: { id: 2950159 } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: { id: { type: "integer", minimum: 1, maximum: 2147483647 } },
    required: ["id"],
  }),
  output: {
    type: "object",
    properties: { id: { type: "integer" }, name: { type: "string" } },
    required: ["id", "name"],
  },
  request: {
    baseUrl: GEOCODING,
    method: "GET",
    path: "/v1/get",
  },
};
