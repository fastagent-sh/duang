// Records real Fundable API responses as fixtures, for the replay check in packages/server/test.
//
//   FUNDABLE_API_KEY=... bun providers/fundable/record.ts
//
// New accounts receive 250 free credits (these 6 real calls take 5.1 credits total). The key is
// read from the environment, is never written anywhere, and the run refuses to write a fixture
// that contains it. Balance fields (`monthly_credits_remaining`, `purchased_credits_remaining`,
// `credit_source`) are stripped from `meta` before writing so account balances are never committed.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://www.tryfundable.ai/api/v1";
const KEPT_ENTRIES = 3;
const INVALID = "vg_invalid_0000000000";
const real = process.env.FUNDABLE_API_KEY;

interface Recording {
  readonly name: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly query?: Record<string, string>;
  readonly body?: Record<string, unknown>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "get-company-invalid-key",
    method: "GET",
    path: "/company",
    query: { domain: "stripe.com" },
    key: "invalid",
  },
  {
    name: "get-company",
    method: "GET",
    path: "/company",
    query: { domain: "stripe.com" },
    key: "real",
  },
  {
    name: "search-company",
    method: "GET",
    path: "/company/search",
    query: { name: "stripe" },
    key: "real",
  },
  {
    name: "search-deals",
    method: "POST",
    path: "/deals",
    body: { page: 0, page_size: 2 },
    key: "real",
  },
  {
    name: "list-investors",
    method: "POST",
    path: "/investors",
    body: { page: 0, page_size: 2 },
    key: "real",
  },
  {
    name: "search-industries",
    method: "GET",
    path: "/industry/search",
    query: { name: "fintech" },
    key: "real",
  },
  {
    name: "search-locations",
    method: "GET",
    path: "/location/search",
    query: { name: "San Francisco" },
    key: "real",
  },
];

const BALANCE_FIELDS = new Set([
  "monthly_credits_remaining",
  "purchased_credits_remaining",
  "credit_source",
]);

function sanitize(value: unknown, key?: string): unknown {
  if (Array.isArray(value))
    return value.slice(0, KEPT_ENTRIES).map((entry) => sanitize(entry));
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value)
      .filter(([name]) => !(key === "meta" && BALANCE_FIELDS.has(name)))
      .map(([name, entry]) => [name, sanitize(entry, name)]);
    return Object.fromEntries(entries);
  }
  if (typeof value === "string" && value.length > 1000)
    return `${value.slice(0, 1000)}...`;
  return value;
}

async function record(recording: Recording, secret: string) {
  const qs =
    recording.query !== undefined
      ? `?${new URLSearchParams(recording.query)}`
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
    operation: `${recording.method} www.tryfundable.ai/api/v1${recording.path}`,
    recorded_at: new Date().toISOString(),
    input:
      recording.query !== undefined
        ? { query: recording.query }
        : { body: recording.body },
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
      body: sanitize(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, FUNDABLE_API_KEY is not set`);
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
      `${recording.name}: Fundable answered ${fixture.response.status}; nothing was written.`,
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
  const used =
    typeof fixture.response.body === "object" && fixture.response.body !== null
      ? (fixture.response.body as { meta?: { credits_used?: number } }).meta
          ?.credits_used
      : undefined;
  console.log(
    `${name}: status ${fixture.response.status}, credits_used=${used ?? "none"}`,
  );
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
