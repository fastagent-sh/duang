export const FORECAST = "https://api.open-meteo.com";
export const ARCHIVE = "https://archive-api.open-meteo.com";
export const GEOCODING = "https://geocoding-api.open-meteo.com";

export const meta = (
  summary: string,
  description: string,
  notes?: string[],
) => ({
  summary,
  description,
  ...(notes === undefined ? {} : { notes }),
});

export const latitude = { type: "number", minimum: -90, maximum: 90 } as const;
export const longitude = {
  type: "number",
  minimum: -180,
  maximum: 180,
} as const;
// A list of variables, as Open-Meteo takes it: names joined by commas.
export const variables = {
  type: "string",
  pattern: "^[a-z0-9_]+(,[a-z0-9_]+)*$",
  maxLength: 1000,
} as const;
export const timezone = {
  type: "string",
  minLength: 1,
  maxLength: 64,
} as const;
export const units = {
  temperature_unit: { enum: ["celsius", "fahrenheit"] },
  wind_speed_unit: { enum: ["kmh", "ms", "mph", "kn"] },
  precipitation_unit: { enum: ["mm", "inch"] },
} as const;

export const variablesNote =
  "Variables are Open-Meteo's own names, such as `temperature_2m`, `precipitation`, `wind_speed_10m`, `weather_code`, `temperature_2m_max` and `precipitation_sum`. `hourly` and `daily` are lists of them joined by commas.";

export const series = {
  type: "object",
  properties: {
    latitude: { type: "number" },
    longitude: { type: "number" },
    timezone: { type: "string" },
  },
  required: ["latitude", "longitude"],
} as const;

// A list of the models to ask for, as Open-Meteo takes it: names joined by commas.
export const models = {
  type: "string",
  pattern: "^[A-Za-z0-9_.]+(,[A-Za-z0-9_.]+)*$",
  maxLength: 500,
} as const;
export const cell_selection = { enum: ["land", "sea", "nearest"] } as const;
export const timeformat = { enum: ["iso8601", "unixtime"] } as const;
