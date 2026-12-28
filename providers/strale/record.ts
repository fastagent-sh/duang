// Records real Strale API responses as fixtures, for the replay check in packages/server/test.
//
//   STRALE_API_KEY=... bun providers/strale/record.ts
//
// New accounts receive €2.00 of trial credit (these 5 real calls take 3 euro cents total). The key
// is read from the environment, is never written anywhere, and the run refuses to write a fixture
// that contains it. `result.wallet_balance_cents` is removed from recorded fixtures so account
// balances are never committed, while `result.price_cents` is kept for replay.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.strale.io";
const KEPT_ENTRIES = 3;
const INVALID = "sk_live_invalid_0000000000";
const real = process.env.STRALE_API_KEY;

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
    name: "execute-capability-invalid-key",
    method: "POST",
    operation: "POST api.strale.io/v1/do",
    path: "/v1/do",
    input: {
      body: {
        capability_slug: "dns-lookup",
        inputs: { domain: "example.com" },
        max_price_cents: 10,
      },
    },
    body: {
      capability_slug: "dns-lookup",
      inputs: { domain: "example.com" },
      max_price_cents: 10,
    },
    key: "invalid",
  },
  {
    name: "execute-capability-free",
    method: "POST",
    operation: "POST api.strale.io/v1/do",
    path: "/v1/do",
    input: {
      body: {
        capability_slug: "dns-lookup",
        inputs: { domain: "example.com" },
        max_price_cents: 10,
      },
    },
    body: {
      capability_slug: "dns-lookup",
      inputs: { domain: "example.com" },
      max_price_cents: 10,
    },
    key: "real",
  },
  {
    name: "execute-capability-paid",
    method: "POST",
    operation: "POST api.strale.io/v1/do",
    path: "/v1/do",
    input: {
      body: {
        capability_slug: "ssl-check",
        inputs: { domain: "stripe.com" },
        max_price_cents: 10,
      },
    },
    body: {
      capability_slug: "ssl-check",
      inputs: { domain: "stripe.com" },
      max_price_cents: 10,
    },
    key: "real",
  },
  {
    name: "list-capabilities",
    method: "GET",
    operation: "GET api.strale.io/v1/capabilities",
    path: "/v1/capabilities",
    input: { query: { category: "validation" } },
    query: { category: "validation" },
    key: "real",
  },
  {
    name: "search-capabilities",
    method: "GET",
    operation: "GET api.strale.io/v1/suggest/typeahead",
    path: "/v1/suggest/typeahead",
    input: { query: { q: "vat", limit: 3 } },
    query: { q: "vat", limit: 3 },
    key: "real",
  },
  {
    name: "list-solutions",
    method: "GET",
    operation: "GET api.strale.io/v1/solutions",
    path: "/v1/solutions",
    input: {},
    key: "real",
  },
];

const DROPPED_KEYS = new Set([
  "wallet_balance_cents",
  "shareable_url",
  "ipHash",
  "fingerprintHash",
]);

function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(sanitize);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([name]) => !DROPPED_KEYS.has(name))
        .map(([name, entry]) => [name, sanitize(entry)]),
    );
  }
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
      body: sanitize(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, STRALE_API_KEY is not set`);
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
      `${recording.name}: Strale answered ${fixture.response.status}; nothing was written.`,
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
  const cents =
    typeof fixture.response.body === "object" && fixture.response.body !== null
      ? (fixture.response.body as { result?: { price_cents?: number } }).result
          ?.price_cents
      : undefined;
  console.log(
    `${name}: status ${fixture.response.status}, price_cents=${cents ?? "none"}`,
  );
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
