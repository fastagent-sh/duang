// Records real FRED responses as fixtures, for the replay check in packages/server/test.
//
//   FRED_API_KEY=... bun providers/fred/record.ts
//
// Costs nothing: the key is free, and FRED allows 120 requests a minute. Without a key only the
// answer to a key that FRED does not know is recorded; with one, every operation is, and each new
// fixture needs its line in `EXPECTED` of provider-fixtures.test.ts. The key is read from the
// environment, is never written anywhere, and the run refuses to write a fixture that contains it.
// It is sent in the query, and it is not part of the recorded address. Request headers are not
// recorded, and of the response headers only the content type is. A list in a response is cut to
// its first entries (the fixture says how long it was).

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ORIGIN = "https://api.stlouisfed.org";
const KEPT_ENTRIES = 3;
const INVALID = "00000000000000000000000000000000";
const real = process.env.FRED_API_KEY;

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  /** The address without the key. */
  readonly url: string;
  /** The real key, or one that FRED has never issued. */
  readonly key: "real" | "invalid";
  /** How FRED takes the key: query parameter on v1, Bearer header on v2. */
  readonly auth?: "query" | "bearer";
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what FRED accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "search-series-invalid-key",
    operation: "search-series",
    input: { search_text: "consumer price index" },
    url: `${ORIGIN}/fred/series/search?file_type=json&search_text=consumer+price+index&limit=20`,
    key: "invalid",
  },
  {
    name: "search-series",
    operation: "search-series",
    input: { search_text: "consumer price index", limit: 5 },
    url: `${ORIGIN}/fred/series/search?file_type=json&search_text=consumer+price+index&limit=5`,
    key: "real",
  },
  {
    name: "search-series-no-result",
    operation: "search-series",
    input: { search_text: "zzqxjkvnoplace12345" },
    url: `${ORIGIN}/fred/series/search?file_type=json&search_text=zzqxjkvnoplace12345&limit=20`,
    key: "real",
  },
  {
    name: "series",
    operation: "series",
    input: { series_id: "CPIAUCSL" },
    url: `${ORIGIN}/fred/series?file_type=json&series_id=CPIAUCSL`,
    key: "real",
  },
  {
    name: "series-no-result",
    operation: "series",
    input: { series_id: "NOSUCHSERIES123" },
    url: `${ORIGIN}/fred/series?file_type=json&series_id=NOSUCHSERIES123`,
    key: "real",
  },
  {
    name: "observations",
    operation: "observations",
    input: { series_id: "UNRATE", sort_order: "desc", limit: 12 },
    url: `${ORIGIN}/fred/series/observations?file_type=json&series_id=UNRATE&sort_order=desc&limit=12`,
    key: "real",
  },
  {
    name: "observations-units",
    operation: "observations",
    input: {
      series_id: "CPIAUCSL",
      units: "pc1",
      observation_start: "2020-01-01",
    },
    url: `${ORIGIN}/fred/series/observations?file_type=json&series_id=CPIAUCSL&observation_start=2020-01-01&units=pc1`,
    key: "real",
  },
  {
    name: "category",
    operation: "category",
    input: { category_id: 32991 },
    url: `${ORIGIN}/fred/category?file_type=json&category_id=32991`,
    key: "real",
  },
  {
    name: "category-children",
    operation: "category-children",
    input: { category_id: 0 },
    url: `${ORIGIN}/fred/category/children?file_type=json&category_id=0`,
    key: "real",
  },
  {
    name: "category-series",
    operation: "category-series",
    input: {
      category_id: 9,
      order_by: "popularity",
      sort_order: "desc",
      limit: 10,
    },
    url: `${ORIGIN}/fred/category/series?file_type=json&category_id=9&order_by=popularity&sort_order=desc&limit=10`,
    key: "real",
  },
  {
    name: "releases",
    operation: "releases",
    input: { limit: 3 },
    url: `${ORIGIN}/fred/releases?file_type=json&limit=3`,
    key: "real",
  },
  {
    name: "sources",
    operation: "sources",
    input: { limit: 3 },
    url: `${ORIGIN}/fred/sources?file_type=json&limit=3`,
    key: "real",
  },
  {
    name: "tags",
    operation: "tags",
    input: { limit: 3 },
    url: `${ORIGIN}/fred/tags?file_type=json&limit=3`,
    key: "real",
  },
  {
    name: "release-observations",
    operation: "release-observations",
    input: { format: "json", release_id: 52 },
    url: `${ORIGIN}/fred/v2/release/observations?format=json&release_id=52`,
    key: "real",
    auth: "bearer",
  },
  {
    name: "release-observations-invalid-key",
    operation: "release-observations",
    input: { format: "json", release_id: 52 },
    url: `${ORIGIN}/fred/v2/release/observations?format=json&release_id=52`,
    key: "invalid",
    auth: "bearer",
  },
  {
    name: "release-observations-no-result",
    operation: "release-observations",
    input: { format: "json", release_id: 999999999 },
    url: `${ORIGIN}/fred/v2/release/observations?format=json&release_id=999999999`,
    key: "real",
    auth: "bearer",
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
  const sent = new URL(recording.url);
  const headers: Record<string, string> = { accept: "application/json" };
  if (recording.auth === "bearer") headers.authorization = `Bearer ${secret}`;
  else sent.searchParams.set("api_key", secret);
  const response = await fetch(sent, {
    method: "GET",
    headers,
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
    operation: `GET ${new URL(recording.url).host}${new URL(recording.url).pathname}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    // FRED takes everything in the query, and the operation takes the same, with its counts as
    // numbers.
    input: {
      query: Object.fromEntries(
        [...new URL(recording.url).searchParams].map(([name, value]) => [
          name,
          name === "limit" ||
          name === "offset" ||
          name === "category_id" ||
          name === "release_id"
            ? Number(value)
            : value,
        ]),
      ),
    },
    // The key is not part of what is recorded: the definition adds it when it sends.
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
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, FRED_API_KEY is not set`);
    continue;
  }
  const fixture = await record(
    recording,
    recording.key === "real" ? (real as string) : INVALID,
  );
  const expected =
    recording.key === "invalid" || recording.name.endsWith("-no-result");
  if (
    fixture.response.status >= 500 ||
    (!expected && fixture.response.status !== 200)
  ) {
    console.error(
      `${recording.name}: FRED answered ${fixture.response.status}; nothing was written.`,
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
