// Records real Serper responses as fixtures, for the replay check in packages/server/test.
//
//   SERPER_API_KEY=... bun providers/serper/record.ts
//
// Costs about forty credits of Serper's free allowance. The key is read from the environment, is
// never written anywhere, and the run refuses to write a fixture that contains it. Request headers
// are not recorded, and of the response headers only the content type is. Long lists in a response
// are cut to their first few entries (the fixture says how long each was), which keeps the shape
// and drops the bulk.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const ADDRESS = "https://google.serper.dev";
const SCRAPE = "https://scrape.serper.dev";
const KEPT_ENTRIES = 3;

interface Recording {
  readonly name: string;
  /** The operation asked, which is also the path it is sent to; a page is read at the scraper's root. */
  readonly operation:
    | "search"
    | "maps"
    | "images"
    | "videos"
    | "news"
    | "places"
    | "shopping"
    | "scholar"
    | "patents"
    | "autocomplete"
    | "reviews"
    | "lens"
    | "scrape-page";
  readonly input: Record<string, unknown>;
  /** The real key, or one that Serper has never issued. */
  readonly key: "real" | "invalid";
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what Serper accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "search",
    operation: "search",
    input: { q: "cloudflare workers" },
    key: "real",
  },
  {
    name: "search-num-20",
    operation: "search",
    input: { q: "cloudflare workers", num: 20 },
    key: "real",
  },
  {
    // Serper took one credit for this, as it does for every num it was asked, so `num` does not
    // raise what a search costs.
    name: "search-num-100",
    operation: "search",
    input: { q: "cloudflare workers", num: 100 },
    key: "real",
  },
  {
    name: "search-no-result",
    operation: "search",
    // An exact phrase of nonsense: Google answers a plain nonsense query with its closest matches.
    input: { q: '"zxqvbnm kjhgfdsa qwpoeiru 7391846205"' },
    key: "real",
  },
  {
    name: "search-invalid-key",
    operation: "search",
    input: { q: "cloudflare workers" },
    key: "invalid",
  },
  {
    name: "maps",
    operation: "maps",
    input: { q: "coffee", ll: "@40.7455096,-74.0083012,14z" },
    key: "real",
  },
  {
    name: "maps-no-result",
    operation: "maps",
    // A place name that does not exist, at a point in the ocean.
    input: { q: "zxqvbnm kjhgfdsa qwpoeiru 7391846205", ll: "@0,-30,14z" },
    key: "real",
  },
  // One call of each of the other operations, for the credits each takes and for the shape of
  // what it answers. Each answered with a `credits` field.
  {
    name: "images",
    operation: "images",
    input: { q: "golden retriever puppy" },
    key: "real",
  },
  {
    name: "videos",
    operation: "videos",
    input: { q: "how to make sourdough bread" },
    key: "real",
  },
  {
    name: "news",
    operation: "news",
    input: { q: "federal reserve interest rates" },
    key: "real",
  },
  {
    name: "places",
    operation: "places",
    input: { q: "pizza", location: "Chicago, Illinois, United States" },
    key: "real",
  },
  {
    name: "shopping",
    operation: "shopping",
    input: { q: "mechanical keyboard" },
    key: "real",
  },
  {
    // Serper's document says two credits; it took one.
    name: "scholar",
    operation: "scholar",
    input: { q: "attention is all you need" },
    key: "real",
  },
  {
    name: "patents",
    operation: "patents",
    input: { q: "solid state battery electrolyte" },
    key: "real",
  },
  {
    name: "autocomplete",
    operation: "autocomplete",
    input: { q: "how to learn" },
    key: "real",
  },
  {
    name: "reviews",
    operation: "reviews",
    input: { cid: "5280283864323421498" },
    key: "real",
  },
  {
    name: "lens",
    operation: "lens",
    input: { url: "https://i.imgur.com/HBrB8p0.png" },
    key: "real",
  },
  {
    name: "scrape-page",
    operation: "scrape-page",
    input: { url: "https://example.com" },
    key: "real",
  },
];

const real = process.env.SERPER_API_KEY;
if (real === undefined || real.length < 16) {
  console.error("Set SERPER_API_KEY to a Serper API key.");
  process.exit(1);
}
const INVALID = "invalid-key-that-serper-never-issued-0000";

function trimmed(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES);
  return value;
}

async function record(recording: Recording) {
  const address =
    recording.operation === "scrape-page"
      ? `${SCRAPE}/`
      : `${ADDRESS}/${recording.operation}`;
  const response = await fetch(address, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "x-api-key": recording.key === "real" ? real : INVALID,
    },
    body: JSON.stringify(recording.input),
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
  const isObject = entries.length > 0;
  const cut = isObject
    ? Object.fromEntries(entries.map(([name, value]) => [name, trimmed(value)]))
    : body;
  // How long each cut list was, so that what a request returned is not lost with the entries.
  const lengths = Object.fromEntries(
    entries.flatMap(([name, value]) =>
      Array.isArray(value) && value.length > KEPT_ENTRIES
        ? [[name, value.length]]
        : [],
    ),
  );
  return {
    operation: `POST ${address.replace("https://", "")}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: { body: recording.input },
    request: { method: "POST", url: address, body: recording.input },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut,
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  const fixture = await record(recording);
  if (recording.key === "real" && fixture.response.status >= 400) {
    console.error(
      `Serper answered ${fixture.response.status} to the real key; nothing was written.`,
    );
    process.exit(1);
  }
  fixtures.set(recording.name, fixture);
}

const files = [...fixtures].map(
  ([name, fixture]) => [name, `${JSON.stringify(fixture, null, 2)}\n`] as const,
);
if (files.some(([, content]) => content.includes(real))) {
  console.error("The key appears in a response; nothing was written.");
  process.exit(1);
}

const directory = new URL("./fixtures/", import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, content] of files)
  writeFileSync(new URL(`${name}.json`, directory), content);

for (const [name, fixture] of fixtures) {
  const body = fixture.response.body;
  const keys =
    typeof body === "object" && body !== null
      ? Object.keys(body).join(", ")
      : "";
  console.log(`${name}: status ${fixture.response.status}; ${keys}`);
}

anonymizeRecordings(new URL("./fixtures/", import.meta.url));
