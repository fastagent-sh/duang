// Records real Open-Meteo responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/open-meteo/record.ts
//
// Nothing here needs a key, an account or a cost: the free service is public. The responses are
// of the weather now, so a recording is of one day, and a list is cut to its first few entries
// (the fixture says how long each was), which keeps the shape and drops the bulk. Request headers
// are not recorded, and of the response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const FORECAST = "https://api.open-meteo.com";
const ARCHIVE = "https://archive-api.open-meteo.com";
const GEOCODING = "https://geocoding-api.open-meteo.com";
const AIR_QUALITY = "https://air-quality-api.open-meteo.com";
const MARINE = "https://marine-api.open-meteo.com";
const FLOOD = "https://flood-api.open-meteo.com";
const KEPT_ENTRIES = 3;

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  readonly url: string;
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what Open-Meteo accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "forecast",
    operation: "forecast",
    input: {
      latitude: 52.52,
      longitude: 13.41,
      current: "temperature_2m,wind_speed_10m",
      daily: "temperature_2m_max,temperature_2m_min",
      forecast_days: 3,
      timezone: "auto",
    },
    url: `${FORECAST}/v1/forecast?latitude=52.52&longitude=13.41&current=temperature_2m%2Cwind_speed_10m&daily=temperature_2m_max%2Ctemperature_2m_min&timezone=auto&forecast_days=3`,
  },
  {
    name: "forecast-unknown-variable",
    operation: "forecast",
    // The definition does not list the variables, so Open-Meteo is the one that refuses this: a
    // 400 with `reason`.
    input: { latitude: 52.52, longitude: 13.41, current: "no_such_variable" },
    url: `${FORECAST}/v1/forecast?latitude=52.52&longitude=13.41&current=no_such_variable`,
  },
  {
    name: "history",
    operation: "history",
    input: {
      latitude: 52.52,
      longitude: 13.41,
      start_date: "2024-01-01",
      end_date: "2024-01-03",
      daily: "temperature_2m_max,precipitation_sum",
      timezone: "UTC",
    },
    url: `${ARCHIVE}/v1/archive?latitude=52.52&longitude=13.41&start_date=2024-01-01&end_date=2024-01-03&daily=temperature_2m_max%2Cprecipitation_sum&timezone=UTC`,
  },
  {
    name: "geocode",
    operation: "geocode",
    input: { name: "Berlin", count: 3 },
    url: `${GEOCODING}/v1/search?name=Berlin&count=3`,
  },
  {
    name: "geocode-no-result",
    operation: "geocode",
    input: { name: "zzqxjkvnoplace" },
    url: `${GEOCODING}/v1/search?name=zzqxjkvnoplace`,
  },
  {
    name: "elevation",
    operation: "elevation",
    input: { latitude: "52.52,48.85", longitude: "13.41,2.35" },
    url: `${FORECAST}/v1/elevation?latitude=52.52%2C48.85&longitude=13.41%2C2.35`,
  },
  {
    name: "geocode-get",
    operation: "geocode-get",
    input: { id: 2950159 },
    url: `${GEOCODING}/v1/get?id=2950159`,
  },
  {
    name: "air-quality",
    operation: "air-quality",
    input: {
      latitude: 52.52,
      longitude: 13.41,
      hourly: "pm10,pm2_5",
      forecast_days: 1,
    },
    url: `${AIR_QUALITY}/v1/air-quality?latitude=52.52&longitude=13.41&hourly=pm10%2Cpm2_5&forecast_days=1`,
  },
  {
    name: "marine",
    operation: "marine",
    input: {
      latitude: 54.5,
      longitude: 8,
      hourly: "wave_height",
      forecast_days: 1,
    },
    url: `${MARINE}/v1/marine?latitude=54.5&longitude=8&hourly=wave_height&forecast_days=1`,
  },
  {
    name: "flood",
    operation: "flood",
    input: {
      latitude: 52.52,
      longitude: 13.41,
      daily: "river_discharge",
      forecast_days: 3,
    },
    url: `${FLOOD}/v1/flood?latitude=52.52&longitude=13.41&daily=river_discharge&forecast_days=3`,
  },
];

/** Every list cut to its first entries, at any depth. */
function cut(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, cut(entry)]),
    );
  return value;
}

async function record(recording: Recording) {
  const response = await fetch(recording.url, {
    method: "GET",
    headers: { accept: "application/json" },
    redirect: "manual",
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  const entries: [string, unknown][] =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? Object.entries(body)
      : [];
  // How long each cut list was, so that what a request returned is not lost with the entries.
  const lengths = Object.fromEntries(
    entries.flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  );
  return {
    operation: `open-meteo/${recording.operation}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: recording.input,
    request: { method: "GET", url: recording.url },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  const fixture = await record(recording);
  if (fixture.response.status >= 500) {
    console.error(
      `${recording.name}: Open-Meteo answered ${fixture.response.status}; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

const directory = new URL("./fixtures/", import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, fixture] of fixtures)
  writeFileSync(
    new URL(`${name}.json`, directory),
    `${JSON.stringify(fixture, null, 2)}\n`,
  );

for (const [name, fixture] of fixtures)
  console.log(`${name}: status ${fixture.response.status}`);

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
