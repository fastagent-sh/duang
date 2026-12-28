// Records real Hacker News responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/hacker-news/record.ts
//
// Nothing here needs a key, an account or a cost: both addresses are public. The responses are of
// what Hacker News has now, so a recording is of one day, and a list is cut to its first few
// entries (the fixture says how long each was), which keeps the shape and drops the bulk. Request
// headers are not recorded, and of the response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const FIREBASE = "https://hacker-news.firebaseio.com/v0";
const ALGOLIA = "https://hn.algolia.com/api/v1";
const KEPT_ENTRIES = 3;

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  readonly url: string;
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what Hacker News accepted is caught.
const NO_SUCH = 999999999999;
const RECORDINGS: readonly Recording[] = [
  {
    name: "stories",
    operation: "stories",
    input: { list: "topstories" },
    url: `${FIREBASE}/topstories.json`,
  },
  {
    name: "stories-show",
    operation: "stories",
    input: { list: "showstories" },
    url: `${FIREBASE}/showstories.json`,
  },
  {
    name: "item",
    operation: "item",
    input: { id: 8863 },
    url: `${FIREBASE}/item/8863.json`,
  },
  {
    name: "item-no-result",
    operation: "item",
    input: { id: NO_SUCH },
    url: `${FIREBASE}/item/${NO_SUCH}.json`,
  },
  {
    name: "user",
    operation: "user",
    input: { id: "pg" },
    url: `${FIREBASE}/user/pg.json`,
  },
  {
    name: "user-no-result",
    operation: "user",
    input: { id: "zzzzz-nobody99" },
    url: `${FIREBASE}/user/zzzzz-nobody99.json`,
  },
  {
    name: "max-item",
    operation: "max-item",
    input: {},
    url: `${FIREBASE}/maxitem.json`,
  },
  {
    name: "updates",
    operation: "updates",
    input: {},
    url: `${FIREBASE}/updates.json`,
  },
  {
    name: "search",
    operation: "search",
    input: { query: "duckdb", tags: "story", hitsPerPage: 3 },
    url: `${ALGOLIA}/search?query=duckdb&tags=story&hitsPerPage=3`,
  },
  {
    name: "search-no-result",
    operation: "search",
    input: { query: "zxqvbnmkjhgfdsaqwpoeiru7391846", tags: "story" },
    url: `${ALGOLIA}/search?query=zxqvbnmkjhgfdsaqwpoeiru7391846&tags=story`,
  },
  {
    name: "search-by-date",
    operation: "search-by-date",
    input: { tags: "story", hitsPerPage: 3 },
    url: `${ALGOLIA}/search_by_date?tags=story&hitsPerPage=3`,
  },
  {
    name: "thread",
    operation: "thread",
    input: { id: 8863 },
    url: `${ALGOLIA}/items/8863`,
  },
  {
    name: "thread-no-result",
    operation: "thread",
    input: { id: NO_SUCH },
    url: `${ALGOLIA}/items/${NO_SUCH}`,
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

async function record(recording: Recording) {
  const response = await fetch(recording.url, {
    method: "GET",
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
      ? Object.entries(body)
      : [];
  // How long each cut list was, so that what a request returned is not lost with the entries.
  const lengths = Object.fromEntries([
    ...(Array.isArray(body) && body.length > KEPT_ENTRIES
      ? [["(body)", body.length]]
      : []),
    ...entries.flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  ]);
  return {
    operation: `hacker-news/${recording.operation}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: recording.input,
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
  const fixture = await record(recording);
  // Only a miss may be anything but a 200, and Hacker News answers its own with a 404 for a thread.
  if (fixture.response.status >= 500) {
    console.error(
      `${recording.name}: Hacker News answered ${fixture.response.status}; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

const directory = new URL("./fixtures/", import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, fixture] of fixtures)
  writeFileSync(
    new URL(`${name}.json`, directory),
    `${JSON.stringify(fixture, null, 2)}\n`,
  );

for (const [name, fixture] of fixtures)
  console.log(`${name}: status ${fixture.response.status}`);

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
