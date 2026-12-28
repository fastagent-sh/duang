// Records real Channel3 responses as fixtures, for the replay check in packages/server/test.
//
//   CHANNEL3_API_KEY=... bun providers/channel3/record.ts
//
// Channel3 includes 1,000 free credits/month (1 credit per search or lookup; product details,
// brands, categories, and websites are free). The key is read from the environment, is never
// written anywhere, and the run refuses to write a fixture that contains it.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.trychannel3.com";
const KEPT_ENTRIES = 3;
const INVALID = "ch3_invalid_000000000000";
const real = process.env.CHANNEL3_API_KEY;

interface Recording {
  readonly name: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly pathParams?: Record<string, string>;
  readonly query?: Record<string, string>;
  readonly body?: Record<string, unknown>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "search-invalid-key",
    method: "POST",
    path: "/v1/search",
    body: { query: "waterproof hiking boots women", limit: 3 },
    key: "invalid",
  },
  {
    name: "search",
    method: "POST",
    path: "/v1/search",
    body: {
      query: "waterproof hiking boots women",
      limit: 3,
      filters: { price: { max_price: 150 }, availability: ["InStock"] },
    },
    key: "real",
  },
  {
    name: "lookup-product",
    method: "POST",
    path: "/v1/lookup",
    body: {
      url: "https://buy.trychannel3.com/0f17cd44-4168-5600-8fbd-0b7f4b3ee577",
    },
    key: "real",
  },
  {
    name: "get-product-detail",
    method: "GET",
    path: "/v1/products/{product_id}",
    pathParams: { product_id: "Vz7JM7m" },
    key: "real",
  },
  {
    name: "search-brands",
    method: "GET",
    path: "/v1/brands/search",
    query: { query: "nike" },
    key: "real",
  },
  {
    name: "search-categories",
    method: "GET",
    path: "/v1/categories/search",
    query: { query: "boots" },
    key: "real",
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

async function record(recording: Recording, secret: string) {
  let concretePath = recording.path;
  if (recording.pathParams) {
    for (const [k, v] of Object.entries(recording.pathParams)) {
      concretePath = concretePath.replace(`{${k}}`, encodeURIComponent(v));
    }
  }
  const url = new URL(`${ORIGIN}${concretePath}`);
  if (recording.query) {
    for (const [k, v] of Object.entries(recording.query)) {
      url.searchParams.set(k, v);
    }
  }
  const headers: Record<string, string> = {
    accept: "application/json",
    "x-api-key": secret,
  };
  if (recording.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  const response = await fetch(url, {
    method: recording.method,
    headers,
    ...(recording.body === undefined
      ? {}
      : { body: JSON.stringify(recording.body) }),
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
    operation: `${recording.method} ${url.host}${recording.path}`,
    recorded_at: new Date().toISOString(),
    input: {
      ...(recording.pathParams === undefined
        ? {}
        : { path: recording.pathParams }),
      ...(recording.query === undefined ? {} : { query: recording.query }),
      ...(recording.body === undefined ? {} : { body: recording.body }),
    },
    request: {
      method: recording.method,
      url: url.toString(),
      ...(recording.body === undefined ? {} : { body: recording.body }),
    },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, CHANNEL3_API_KEY is not set`);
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
      `${recording.name}: Channel3 answered ${fixture.response.status}; nothing was written.`,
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
