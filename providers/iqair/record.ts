// Records real IQAir AirVisual API responses as fixtures, for the replay check in packages/server/test.
//
//   IQAIR_API_KEY=... bun providers/iqair/record.ts
//
// The free Community plan allows 10,000 calls/month for city-level air quality and weather.
// The key is read from the environment, is never written anywhere, and the run refuses to write a
// fixture that contains it. Only `content-type` is kept from response headers.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.airvisual.com";
const KEPT_ENTRIES = 5;
const INVALID = "00000000-0000-0000-0000-000000000000";
const real = process.env.IQAIR_API_KEY;

interface Recording {
  readonly name: string;
  readonly path: string;
  readonly query: Record<string, string | number>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "list-countries-invalid-key",
    path: "/v2/countries",
    query: {},
    key: "invalid",
  },
  {
    name: "get-city-invalid-key",
    path: "/v2/city",
    query: { city: "Los Angeles", state: "California", country: "USA" },
    key: "invalid",
  },
  {
    name: "list-countries",
    path: "/v2/countries",
    query: {},
    key: "real",
  },
  {
    name: "list-states",
    path: "/v2/states",
    query: { country: "USA" },
    key: "real",
  },
  {
    name: "list-cities",
    path: "/v2/cities",
    query: { state: "California", country: "USA" },
    key: "real",
  },
  {
    name: "get-city",
    path: "/v2/city",
    query: { city: "Los Angeles", state: "California", country: "USA" },
    key: "real",
  },
  {
    name: "get-nearest-city",
    path: "/v2/nearest_city",
    query: { lat: 35.6762, lon: 139.6503 },
    key: "real",
  },
];

function cut(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, cut(entry)]),
    );
  return value;
}

async function record(recording: Recording, secret: string) {
  const publicParams = new URLSearchParams(
    Object.entries(recording.query).map(([k, v]) => [k, String(v)]),
  );
  const sentParams = new URLSearchParams(publicParams);
  sentParams.set("key", secret);
  const publicQs = publicParams.toString();
  const publicUrl = publicQs
    ? `${ORIGIN}${recording.path}?${publicQs}`
    : `${ORIGIN}${recording.path}`;
  const response = await fetch(`${ORIGIN}${recording.path}?${sentParams}`, {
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
  return {
    operation: `GET api.airvisual.com${recording.path}`,
    recorded_at: new Date().toISOString(),
    input:
      Object.keys(recording.query).length > 0 ? { query: recording.query } : {},
    request: {
      method: "GET",
      url: publicUrl,
    },
    response: {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") ?? "",
      },
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, IQAIR_API_KEY is not set`);
    continue;
  }
  const fixture = await record(
    recording,
    recording.key === "real" ? (real as string) : INVALID,
  );
  const expectedError = recording.key === "invalid";
  if (
    fixture.response.status >= 500 ||
    (!expectedError && fixture.response.status !== 200)
  ) {
    console.error(
      `${recording.name}: IQAir answered ${fixture.response.status}; nothing was written.`,
      JSON.stringify(fixture.response.body),
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

const files = [...fixtures].map(
  ([name, fixture]) => [name, `${JSON.stringify(fixture, null, 2)}\n`] as const,
);
for (const secret of [real, INVALID])
  if (
    secret !== undefined &&
    files.some(([, content]) => content.includes(secret))
  ) {
    console.error("A key appears in a response; nothing was written.");
    process.exit(1);
  }

const directory = new URL("./fixtures/", import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, content] of files)
  writeFileSync(new URL(`${name}.json`, directory), content);

for (const [name, fixture] of fixtures)
  console.log(`${name}: status ${fixture.response.status}`);

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
