// Records real Keenable responses as fixtures, for the replay check in packages/server/test.
//
//   KEENABLE_API_KEY=... bun providers/keenable/record.ts
//
// With a real key each successful call takes one credit from the account's monthly free allowance
// (100,000 a month). The key is read from the environment, is never written anywhere, and the run
// refuses to write a fixture that contains it.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.keenable.ai";
const INVALID = "keen_invalid_0000000000000000";
const real = process.env.KEENABLE_API_KEY;

interface Recording {
  readonly name: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly query?: Record<string, string | number | boolean>;
  readonly body?: Record<string, unknown>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "search-invalid-key",
    method: "POST",
    path: "/v1/search",
    body: { query: "post-training quantization LLM" },
    key: "invalid",
  },
  {
    name: "search",
    method: "POST",
    path: "/v1/search",
    body: {
      query: "post-training quantization LLM",
      site: "arxiv.org",
      max_results: 3,
      snippet_max_length: 300,
    },
    key: "real",
  },
  {
    name: "search-realtime",
    method: "POST",
    path: "/v1/search",
    body: {
      query: "TypeScript release notes",
      mode: "realtime",
      max_results: 3,
      snippet_max_length: 300,
    },
    key: "real",
  },
  {
    name: "fetch",
    method: "GET",
    path: "/v1/fetch",
    query: { url: "https://example.com" },
    key: "real",
  },
  {
    name: "fetch-live",
    method: "GET",
    path: "/v1/fetch",
    query: { url: "https://example.com", live: true },
    key: "real",
  },
  {
    name: "fetch-prompt",
    method: "GET",
    path: "/v1/fetch",
    query: {
      url: "https://example.com",
      prompt: "List the headings of the page.",
    },
    key: "real",
  },
];

async function record(recording: Recording, secret: string) {
  const url = new URL(`${ORIGIN}${recording.path}`);
  if (recording.query) {
    for (const [k, v] of Object.entries(recording.query)) {
      url.searchParams.set(k, String(v));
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
    operation: `${recording.method} ${url.host}${url.pathname}`,
    recorded_at: new Date().toISOString(),
    input: {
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
      body,
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, KEENABLE_API_KEY is not set`);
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
      `${recording.name}: Keenable answered ${fixture.response.status}; nothing was written.`,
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
