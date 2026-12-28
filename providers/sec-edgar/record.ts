// Records real SEC EDGAR responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/sec-edgar/record.ts
//
// Nothing here needs a key, an account or a cost. The SEC does refuse a request that does not name
// its sender, so each one carries the `User-Agent` that provider.ts sends. A list is cut to its
// first few entries (the fixture says how long each was), which keeps the shape and drops the
// bulk. Request headers are not recorded, and of the response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const DATA = "https://data.sec.gov";
const SEARCH = "https://efts.sec.gov";
// The same as `headers` of provider.ts.
const USER_AGENT = "duang fastagent-sh";
const KEPT_ENTRIES = 3;

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  readonly url: string;
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what the SEC accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "search-companies",
    operation: "search-companies",
    input: { q: "apple" },
    url: `${SEARCH}/LATEST/search-index?keysTyped=apple`,
  },
  {
    name: "search-companies-no-result",
    operation: "search-companies",
    input: { q: "zzqxkv" },
    url: `${SEARCH}/LATEST/search-index?keysTyped=zzqxkv`,
  },
  {
    name: "search-filings",
    operation: "search-filings",
    input: {
      q: '"supply chain"',
      forms: "10-K",
      ciks: "320193",
      start_date: "2024-01-01",
      end_date: "2024-12-31",
    },
    url: `${SEARCH}/LATEST/search-index?category=custom&q=%22supply+chain%22&forms=10-K&ciks=0000320193&dateRange=custom&startdt=2024-01-01&enddt=2024-12-31`,
  },
  {
    name: "search-filings-no-result",
    operation: "search-filings",
    input: { q: "zzqxjkvnoplace12345" },
    url: `${SEARCH}/LATEST/search-index?category=custom&q=zzqxjkvnoplace12345`,
  },
  {
    name: "submissions",
    operation: "submissions",
    input: { cik: "320193" },
    url: `${DATA}/submissions/CIK0000320193.json`,
  },
  {
    name: "submissions-part",
    operation: "submissions",
    input: { cik: "320193", part: 1 },
    url: `${DATA}/submissions/CIK0000320193-submissions-001.json`,
  },
  {
    name: "company-facts",
    operation: "company-facts",
    input: { cik: "320193" },
    url: `${DATA}/api/xbrl/companyfacts/CIK0000320193.json`,
  },
  {
    name: "company-concept",
    operation: "company-concept",
    input: { cik: "320193", taxonomy: "us-gaap", tag: "Assets" },
    url: `${DATA}/api/xbrl/companyconcept/CIK0000320193/us-gaap/Assets.json`,
  },
  {
    name: "frames",
    operation: "frames",
    input: {
      taxonomy: "us-gaap",
      tag: "AccountsPayableCurrent",
      unit: "USD",
      period: "CY2019Q1I",
    },
    url: `${DATA}/api/xbrl/frames/us-gaap/AccountsPayableCurrent/USD/CY2019Q1I.json`,
  },
];

/**
 * The facts of a company are an object of every tag it reports, and the tags are what is long: they
 * are cut to the first few of each taxonomy.
 */
function fewTags(body: unknown): unknown {
  if (typeof body !== "object" || body === null || !("facts" in body))
    return body;
  const { facts, ...rest } = body as { facts: Record<string, object> };
  return {
    ...rest,
    facts: Object.fromEntries(
      Object.entries(facts)
        .slice(0, KEPT_ENTRIES)
        .map(([taxonomy, tags]) => [
          taxonomy,
          Object.fromEntries(Object.entries(tags).slice(0, KEPT_ENTRIES)),
        ]),
    ),
  };
}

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
    headers: { accept: "application/json", "user-agent": USER_AGENT },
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
    operation: `sec-edgar/${recording.operation}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: recording.input,
    request: { method: "GET", url: recording.url },
    response: {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "" },
      body: cut(fewTags(body)),
    },
  };
}

const fixtures = new Map<string, Awaited<ReturnType<typeof record>>>();
for (const recording of RECORDINGS) {
  const fixture = await record(recording);
  if (fixture.response.status !== 200) {
    console.error(
      `${recording.name}: the SEC answered ${fixture.response.status}; nothing was written.`,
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
