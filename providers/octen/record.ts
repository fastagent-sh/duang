// Records real Octen responses as fixtures, for the replay check in packages/server/test.
//
//   OCTEN_API_KEY=... bun providers/octen/record.ts
//
// New Octen accounts include $5 in free balance (search, pulse-search, news-search, and
// broad-search work immediately; extract, image-search, business-search, place-search, answer,
// and embeddings require a payment method on file). The key is read from the environment, is
// never written anywhere, and the run refuses to write a fixture that contains it.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.octen.ai";
const KEPT_ENTRIES = 3;
const INVALID = "oct_invalid_0000000000";
const real = process.env.OCTEN_API_KEY;

interface Recording {
  readonly name: string;
  readonly path: string;
  readonly body: Record<string, unknown>;
  readonly key: "real" | "invalid";
}

const RECORDINGS: readonly Recording[] = [
  {
    name: "search-invalid-key",
    path: "/search",
    body: { query: "solid-state batteries research 2026", count: 3 },
    key: "invalid",
  },
  {
    name: "search",
    path: "/search",
    body: { query: "solid-state batteries research 2026", count: 3 },
    key: "real",
  },
  {
    name: "pulse-search-lite",
    path: "/pulse-search",
    body: { query: "cloudflare workers", mode: "lite", count: 3 },
    key: "real",
  },
  {
    name: "pulse-search-standard",
    path: "/pulse-search",
    body: { query: "cloudflare workers", mode: "standard", count: 3 },
    key: "real",
  },
  {
    name: "news-search",
    path: "/news-search",
    body: { query: "artificial intelligence chips", count: 3 },
    key: "real",
  },
  {
    name: "broad-search",
    path: "/broad-search",
    body: { query: "major AI chip makers", max_queries: 2 },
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
  const url = `${ORIGIN}${recording.path}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify(recording.body),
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
    operation: `POST api.octen.ai${recording.path}`,
    recorded_at: new Date().toISOString(),
    input: { body: recording.body },
    request: {
      method: "POST",
      url,
      body: recording.body,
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
    console.log(`${recording.name}: skipped, OCTEN_API_KEY is not set`);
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
      `${recording.name}: Octen answered ${fixture.response.status}; nothing was written.`,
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
