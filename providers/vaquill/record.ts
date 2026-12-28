// Records real Vaquill API responses as fixtures, for the replay check in packages/server/test.
//
//   VAQUILL_API_KEY=... bun providers/vaquill/record.ts
//
// New accounts receive 1,000 free credits (these 6 real calls take ~10 credits total). The key is
// read from the environment, is never written anywhere, and the run refuses to write a fixture
// that contains it. Only `content-type` is kept from response headers.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.vaquill.ai";
const KEPT_ENTRIES = 3;
const INVALID = "vq_key_invalid_0000000000";
const real = process.env.VAQUILL_API_KEY;

interface Recording {
  readonly name: string;
  readonly method: "GET" | "POST";
  readonly operation: string;
  readonly path: string;
  readonly input: Record<string, unknown>;
  readonly query?: Record<string, string | number>;
  readonly body?: Record<string, unknown>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "list-statutes-coverage-invalid-key",
    method: "GET",
    operation: "GET api.vaquill.ai/api/v1/us/statutes/coverage",
    path: "/api/v1/us/statutes/coverage",
    input: {},
    key: "invalid",
  },
  {
    name: "list-statutes-coverage",
    method: "GET",
    operation: "GET api.vaquill.ai/api/v1/us/statutes/coverage",
    path: "/api/v1/us/statutes/coverage",
    input: {},
    key: "real",
  },
  {
    name: "resolve-statute-citation",
    method: "GET",
    operation: "GET api.vaquill.ai/api/v1/us/statutes/resolve",
    path: "/api/v1/us/statutes/resolve",
    input: { query: { cite: "42 U.S.C. 1983" } },
    query: { cite: "42 U.S.C. 1983" },
    key: "real",
  },
  {
    name: "search-statutes",
    method: "POST",
    operation: "POST api.vaquill.ai/api/v1/us/statutes/search",
    path: "/api/v1/us/statutes/search",
    input: {
      body: { query: "civil action for deprivation of rights", limit: 3 },
    },
    body: { query: "civil action for deprivation of rights", limit: 3 },
    key: "real",
  },
  {
    name: "count-statute-sections",
    method: "POST",
    operation: "POST api.vaquill.ai/api/v1/us/statutes/count",
    path: "/api/v1/us/statutes/count",
    input: { body: { corpusType: "USC", titleNumber: 15 } },
    body: { corpusType: "USC", titleNumber: 15 },
    key: "real",
  },
  {
    name: "list-rulemaking-dockets",
    method: "GET",
    operation: "GET api.vaquill.ai/api/v1/us/rulemaking/dockets/list",
    path: "/api/v1/us/rulemaking/dockets/list",
    input: { query: { agencyId: "SEC", limit: 3 } },
    query: { agencyId: "SEC", limit: 3 },
    key: "real",
  },
  {
    name: "get-rulemaking-coverage",
    method: "GET",
    operation: "GET api.vaquill.ai/api/v1/us/rulemaking/coverage",
    path: "/api/v1/us/rulemaking/coverage",
    input: {},
    key: "real",
  },
];

function cut(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, cut(entry)]),
    );
  if (typeof value === "string" && value.length > 1000)
    return `${value.slice(0, 1000)}...`;
  return value;
}

async function record(recording: Recording, secret: string) {
  const qs =
    recording.query !== undefined
      ? `?${new URLSearchParams(
          Object.entries(recording.query).map(([k, v]) => [k, String(v)]),
        )}`
      : "";
  const url = `${ORIGIN}${recording.path}${qs}`;
  const response = await fetch(url, {
    method: recording.method,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${secret}`,
      ...(recording.body !== undefined
        ? { "content-type": "application/json" }
        : {}),
    },
    ...(recording.body !== undefined
      ? { body: JSON.stringify(recording.body) }
      : {}),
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
    operation: recording.operation,
    recorded_at: new Date().toISOString(),
    input: recording.input,
    request: {
      method: recording.method,
      url,
      ...(recording.body !== undefined ? { body: recording.body } : {}),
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
    console.log(`${recording.name}: skipped, VAQUILL_API_KEY is not set`);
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
      `${recording.name}: Vaquill answered ${fixture.response.status}; nothing was written.`,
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

for (const [name, fixture] of fixtures) {
  const consumed =
    typeof fixture.response.body === "object" && fixture.response.body !== null
      ? (fixture.response.body as { meta?: { creditsConsumed?: number } }).meta
          ?.creditsConsumed
      : undefined;
  console.log(
    `${name}: status ${fixture.response.status}, creditsConsumed=${consumed ?? "none"}`,
  );
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
