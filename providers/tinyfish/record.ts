// Records real TinyFish responses as fixtures, for the replay check in packages/server/test.
//
//   TINYFISH_API_KEY=... bun providers/tinyfish/record.ts
//
// TinySearch and TinyFetch have free Hobby allowances and never draw from the Wallet. The key is
// read from the environment, is never written anywhere, and the run refuses to write a fixture
// that contains it. Only `content-type` is kept from response headers.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const SEARCH = "https://api.search.tinyfish.ai";
const FETCH = "https://api.fetch.tinyfish.ai";
const KEPT_ENTRIES = 3;
const INVALID = "tf_invalid_0000000000";
const real = process.env.TINYFISH_API_KEY;

interface Recording {
  readonly name: string;
  readonly method: "GET" | "POST";
  readonly origin: string;
  readonly path: string;
  readonly operation: string;
  readonly query?: Record<string, string>;
  readonly body?: Record<string, unknown>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "search-web-invalid-key",
    method: "GET",
    origin: SEARCH,
    path: "/",
    operation: "GET api.search.tinyfish.ai/",
    query: { query: "solid state batteries 2026" },
    key: "invalid",
  },
  {
    name: "search-web",
    method: "GET",
    origin: SEARCH,
    path: "/",
    operation: "GET api.search.tinyfish.ai/",
    query: { query: "solid state batteries 2026" },
    key: "real",
  },
  {
    name: "search-news",
    method: "GET",
    origin: SEARCH,
    path: "/",
    operation: "GET api.search.tinyfish.ai/",
    query: { query: "EU AI Act", domain_type: "news" },
    key: "real",
  },
  {
    name: "fetch-urls-invalid-key",
    method: "POST",
    origin: FETCH,
    path: "/",
    operation: "POST api.fetch.tinyfish.ai/",
    body: { urls: ["https://example.com"], format: "markdown" },
    key: "invalid",
  },
  {
    name: "fetch-urls",
    method: "POST",
    origin: FETCH,
    path: "/",
    operation: "POST api.fetch.tinyfish.ai/",
    body: { urls: ["https://example.com"], format: "markdown" },
    key: "real",
  },
];

/** Every list cut to its first entries, at any depth, and long text trimmed. */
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
      ? `?${new URLSearchParams(recording.query)}`
      : "";
  const url = `${recording.origin}${recording.path}${qs}`;
  const response = await fetch(url, {
    method: recording.method,
    headers: {
      accept: "application/json",
      "X-API-Key": secret,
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
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, TINYFISH_API_KEY is not set`);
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
      `${recording.name}: TinyFish answered ${fixture.response.status}; nothing was written.`,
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
