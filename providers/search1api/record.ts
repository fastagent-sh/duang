// Records real Search1API responses as fixtures, for the replay check in packages/server/test.
//
//   SEARCH1API_API_KEY=... bun providers/search1api/record.ts
//
// New accounts receive 100 free credits (search/news/crawl/sitemap take 1, maps takes 3). The key
// is read from the environment, is never written anywhere, and the run refuses to write a fixture
// that contains it. Only `content-type` and `x-search1api-credits` are kept from response headers.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.search1api.com";
const KEPT_ENTRIES = 3;
const INVALID = "s1_invalid_0000000000";
const real = process.env.SEARCH1API_API_KEY;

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
    body: { query: "EU AI Act 2026", max_results: 3 },
    key: "invalid",
  },
  {
    name: "search",
    path: "/search",
    body: { query: "EU AI Act 2026", max_results: 3 },
    key: "real",
  },
  {
    name: "news",
    path: "/news",
    body: { query: "EU AI Act", max_results: 3 },
    key: "real",
  },
  {
    name: "crawl",
    path: "/crawl",
    body: { url: "https://example.com" },
    key: "real",
  },
  {
    name: "maps",
    path: "/maps",
    body: { query: "coffee shops near Shibuya", max_results: 3 },
    key: "real",
  },
  {
    name: "sitemap",
    path: "/sitemap",
    body: { url: "https://example.com", type: "all" },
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
  if (typeof value === "string" && value.length > 1200)
    return `${value.slice(0, 1200)}...`;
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
  const keptHeaders: Record<string, string> = {
    "content-type": response.headers.get("content-type") ?? "",
  };
  const credits = response.headers.get("x-search1api-credits");
  if (credits !== null) keptHeaders["x-search1api-credits"] = credits;
  return {
    operation: `POST api.search1api.com${recording.path}`,
    recorded_at: new Date().toISOString(),
    input: { body: recording.body },
    request: {
      method: "POST",
      url,
      body: recording.body,
    },
    response: {
      status: response.status,
      headers: keptHeaders,
      body: cut(body),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, SEARCH1API_API_KEY is not set`);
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
      `${recording.name}: Search1API answered ${fixture.response.status}; nothing was written.`,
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
  console.log(
    `${name}: status ${fixture.response.status}, x-search1api-credits=${fixture.response.headers["x-search1api-credits"] ?? "none"}`,
  );

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
