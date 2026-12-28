// Records real SerpApi responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/serpapi/record.ts
//   SERPAPI_API_KEY=... bun providers/serpapi/record.ts
//
// SerpApi answers the query `coffee` without a key (its documentation's own example), so the
// successes are recorded with no key and cost nothing. With a key in the environment, the run also
// records what only a real account can show, such as a search with no results. The key is read from
// the environment, is never written anywhere, and the run refuses to write a fixture that contains
// it. Request headers are not recorded, and of the response headers only the content type is. Long
// lists in a response are cut to their first few entries (the fixture says how long each was), and
// the favicon that each result carries as a data URL is dropped, which keeps the shape and drops
// the bulk.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ADDRESS = "https://serpapi.com/search.json";
const KEPT_ENTRIES = 3;
const INVALID = "invalid-key-that-serpapi-never-issued-0000";

interface Recording {
  readonly name: string;
  readonly operation: string;
  /** What the operation fixes in every request (its `query`), which an input does not carry. */
  readonly fixed: Record<string, string>;
  /** The operation's input; it can read what was recorded before it. */
  readonly input: (
    done: Map<string, Fixture>,
  ) => Record<string, string | number>;
  /** None: no key at all. Real: the key of the environment. Invalid: one SerpApi never issued. */
  readonly key: "none" | "real" | "invalid";
}
interface Fixture {
  readonly operation: string;
  readonly recorded_at: string;
  readonly cut_from: Record<string, number>;
  readonly input: { readonly query: Record<string, string | number> };
  readonly request: { readonly method: string; readonly url: string };
  readonly response: {
    readonly status: number;
    readonly headers: Record<string, string>;
    readonly body: unknown;
  };
}

const GOOGLE = { engine: "google" };
const MAPS = { engine: "google_maps", type: "search" };

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what SerpApi accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "search",
    operation: "search",
    fixed: GOOGLE,
    input: () => ({ q: "coffee" }),
    key: "none",
  },
  {
    name: "search-localized",
    operation: "search",
    fixed: GOOGLE,
    input: () => ({
      q: "coffee",
      location: "Austin, Texas, United States",
      gl: "us",
      hl: "en",
    }),
    key: "none",
  },
  {
    name: "search-page-2",
    operation: "search",
    fixed: GOOGLE,
    input: () => ({ q: "coffee", start: 10 }),
    key: "none",
  },
  {
    name: "search-invalid-key",
    operation: "search",
    fixed: GOOGLE,
    input: () => ({ q: "coffee" }),
    key: "invalid",
  },
  {
    name: "search-no-result",
    operation: "search",
    fixed: GOOGLE,
    // An invalid TLD with a unique quoted token: plain nonsense phrases get spelling-corrected by Google.
    input: () => ({ q: 'site:example.invalid "duang998877665544332211"' }),
    key: "real",
  },
  {
    name: "maps-search",
    operation: "maps-search",
    fixed: MAPS,
    input: () => ({ q: "coffee" }),
    key: "none",
  },
  {
    name: "maps-search-around",
    operation: "maps-search",
    fixed: MAPS,
    input: () => ({
      q: "coffee",
      ll: "@40.7455096,-74.0083012,14z",
      min_rating: "4.5",
      open_state: "now",
    }),
    key: "none",
  },
  {
    name: "maps-search-page-2",
    operation: "maps-search",
    fixed: MAPS,
    input: () => ({ q: "coffee", start: 20 }),
    key: "none",
  },
  {
    name: "maps-place",
    operation: "maps-place",
    fixed: { engine: "google_maps", type: "place" },
    // A place that the search above found.
    input: (done) => {
      const body = done.get("maps-search")?.response.body as
        | { local_results?: { place_id?: string }[] }
        | undefined;
      const found = body?.local_results?.[0]?.place_id;
      if (found === undefined) throw new Error("maps-search found no place");
      return { place_id: found };
    },
    // Only the keyless demo query is answered without a key, and a place is not one.
    key: "real",
  },
  {
    name: "autocomplete",
    operation: "autocomplete",
    fixed: { engine: "google_autocomplete" },
    input: () => ({ q: "coffee" }),
    key: "none",
  },
  {
    name: "autocomplete-localized",
    operation: "autocomplete",
    fixed: { engine: "google_autocomplete" },
    input: () => ({ q: "coffee", gl: "de", hl: "de" }),
    key: "none",
  },
  ...[
    ["news-search", "google_news", { q: "coffee" }],
    [
      "news-search-localized",
      "google_news",
      { q: "coffee", gl: "de", hl: "de" },
    ],
    ["shopping-search", "google_shopping", { q: "coffee" }],
    [
      "shopping-search-filtered",
      "google_shopping",
      {
        q: "coffee",
        min_price: 5,
        max_price: 30,
        sort_by: "1",
        free_shipping: true,
      },
    ],
    ["images-search", "google_images", { q: "coffee" }],
    ["images-search-page-2", "google_images", { q: "coffee", ijn: 1 }],
    [
      "images-search-recent",
      "google_images",
      { q: "coffee", period_unit: "w", period_value: 3, imgar: "w" },
    ],
    ["videos-search", "google_videos", { q: "coffee" }],
    ["videos-search-page-2", "google_videos", { q: "coffee", start: 10 }],
    ["scholar-search", "google_scholar", { q: "coffee" }],
    ["scholar-search-page-2", "google_scholar", { q: "coffee", start: 10 }],
    ["jobs-search", "google_jobs", { q: "coffee" }],
  ].map(
    ([name, engine, input]): Recording => ({
      name: name as string,
      // The operation is the name up to its variant: `images-search-page-2` is `images-search`.
      operation: (name as string).replace(/^(\w+-search)(-.*)?$/, "$1"),
      fixed: { engine: engine as string },
      input: () => input as Record<string, string | number>,
      key: "none",
    }),
  ),
  ...[
    ["trends-interest-over-time", "TIMESERIES", { q: "coffee" }],
    [
      "trends-interest-over-time-compared",
      "TIMESERIES",
      { q: "coffee,tea", geo: "US", date: "today 3-m" },
    ],
    ["trends-interest-by-region", "GEO_MAP_0", { q: "coffee" }],
    ["trends-related-topics", "RELATED_TOPICS", { q: "coffee" }],
    ["trends-related-queries", "RELATED_QUERIES", { q: "coffee" }],
  ].map(
    ([name, type, input]): Recording => ({
      name: name as string,
      operation: (name as string).replace(
        /^(trends-(?:interest-over-time|interest-by-region|related-topics|related-queries)).*$/,
        "$1",
      ),
      fixed: { engine: "google_trends", data_type: type as string },
      input: () => input as Record<string, string | number>,
      // Only the demo query is answered without a key: two terms are not it.
      key: (input as { q: string }).q === "coffee" ? "none" : "real",
    }),
  ),
];

const real = process.env.SERPAPI_API_KEY;
const onlyReal = process.env.SERPAPI_ONLY_REAL === "1";

function trimmed(value: unknown): unknown {
  return Array.isArray(value) ? value.slice(0, KEPT_ENTRIES) : value;
}

function withoutFavicons(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutFavicons);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([name]) => name !== "favicon")
      .map(([name, inner]) => [name, withoutFavicons(inner)]),
  );
}

async function record(
  recording: Recording,
  done: Map<string, Fixture>,
): Promise<Fixture> {
  const input = recording.input(done);
  const query = new URLSearchParams({
    ...recording.fixed,
    ...Object.fromEntries(
      Object.entries(input).map(([name, value]) => [name, String(value)]),
    ),
  });
  const secret =
    recording.key === "real"
      ? real
      : recording.key === "invalid"
        ? INVALID
        : undefined;
  const sent = new URLSearchParams(query);
  if (secret !== undefined) sent.set("api_key", secret);
  const response = await fetch(`${ADDRESS}?${sent}`, {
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
  const entries: [string, unknown][] =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? Object.entries(withoutFavicons(body) as Record<string, unknown>)
      : [];
  const cut =
    entries.length > 0
      ? Object.fromEntries(
          entries.map(([name, value]) => [name, trimmed(value)]),
        )
      : body;
  // How long each cut list was, so that what a request returned is not lost with the entries.
  const lengths = Object.fromEntries(
    entries.flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  );
  const fixedQuery = new URLSearchParams(recording.fixed);
  return {
    operation: `GET serpapi.com/search.json?${fixedQuery}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: { query: input },
    // The key is not part of what is recorded: the definition adds it when it sends.
    request: { method: "GET", url: `${ADDRESS}?${query}` },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut,
    },
  };
}

const fixtures = new Map<string, Fixture>();
const directory = new URL("./fixtures/", import.meta.url);
if (onlyReal) {
  // Load existing maps-search fixture so maps-place can read a place_id from it.
  const mapsSearch = JSON.parse(
    readFileSync(new URL("maps-search.json", directory), "utf8"),
  ) as Fixture;
  fixtures.set("maps-search", mapsSearch);
}
for (const recording of RECORDINGS) {
  if (onlyReal && recording.key !== "real") continue;
  if (recording.key === "real" && real === undefined) {
    console.log(`${recording.name}: skipped, SERPAPI_API_KEY is not set`);
    continue;
  }
  const fixture = await record(recording, fixtures);
  if (recording.key !== "invalid" && fixture.response.status >= 400) {
    console.error(
      `SerpApi answered ${fixture.response.status} to ${recording.name}; nothing was written.`,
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

mkdirSync(directory, { recursive: true });
for (const [name, content] of files) {
  if (onlyReal && name === "maps-search") continue;
  writeFileSync(new URL(`${name}.json`, directory), content);
}

for (const [name, fixture] of fixtures) {
  const body = fixture.response.body;
  const keys =
    typeof body === "object" && body !== null
      ? Object.keys(body).join(", ")
      : "";
  console.log(`${name}: status ${fixture.response.status}; ${keys}`);
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
