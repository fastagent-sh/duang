// Records real Polymarket responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/polymarket/record.ts
//
// Nothing here needs a key, an account or a cost: Gamma and the CLOB's reads are public. The
// responses are of the markets now, so a recording is of one moment, and a list is cut to its first
// few entries (the fixture says how long each was), which keeps the shape and drops the bulk.
// Request headers are not recorded, and of the response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const GAMMA = "https://gamma-api.polymarket.com";
const CLOB = "https://clob.polymarket.com";
const KEPT_ENTRIES = 3;
const KEPT_FIELDS = 80;
const KEPT_ROW = 12;

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  readonly url: string;
  readonly method?: "POST";
  readonly body?: unknown;
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what Polymarket accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "search",
    operation: "search",
    input: { q: "fed rate", limit_per_type: 2 },
    url: `${GAMMA}/public-search?q=fed+rate&limit_per_type=2`,
  },
  {
    name: "search-no-result",
    operation: "search",
    input: { q: "zzqxjkvnomatch99" },
    url: `${GAMMA}/public-search?q=zzqxjkvnomatch99`,
  },
  {
    name: "markets",
    operation: "markets",
    input: {
      active: true,
      closed: false,
      order: "volume24hr",
      ascending: false,
      limit: 2,
    },
    url: `${GAMMA}/markets?active=true&closed=false&order=volume24hr&ascending=false&limit=2`,
  },
  {
    name: "market",
    operation: "market",
    input: {
      slug: "will-there-be-no-change-in-fed-interest-rates-after-the-december-2026-meeting-20260729232808635",
    },
    url: `${GAMMA}/markets/slug/will-there-be-no-change-in-fed-interest-rates-after-the-december-2026-meeting-20260729232808635`,
  },
  {
    name: "market-no-result",
    operation: "market",
    input: { slug: "zzz-no-such-market-xyz" },
    url: `${GAMMA}/markets/slug/zzz-no-such-market-xyz`,
  },
  {
    name: "events",
    operation: "events",
    input: {
      active: true,
      closed: false,
      order: "volume24hr",
      ascending: false,
      limit: 2,
    },
    url: `${GAMMA}/events?active=true&closed=false&order=volume24hr&ascending=false&limit=2`,
  },
  {
    name: "event",
    operation: "event",
    input: { slug: "fed-decision-in-december-20260729232808632" },
    url: `${GAMMA}/events/slug/fed-decision-in-december-20260729232808632`,
  },
  {
    name: "book",
    operation: "book",
    input: {
      token_id:
        "42865728742506860386768556888821101266630139112044622335353850919229585308601",
    },
    url: `${CLOB}/book?token_id=42865728742506860386768556888821101266630139112044622335353850919229585308601`,
  },
  {
    name: "book-no-result",
    operation: "book",
    input: { token_id: "123" },
    url: `${CLOB}/book?token_id=123`,
  },
  {
    name: "price",
    operation: "price",
    input: {
      token_id:
        "42865728742506860386768556888821101266630139112044622335353850919229585308601",
      side: "BUY",
    },
    url: `${CLOB}/price?token_id=42865728742506860386768556888821101266630139112044622335353850919229585308601&side=BUY`,
  },
  {
    name: "midpoint",
    operation: "midpoint",
    input: {
      token_id:
        "42865728742506860386768556888821101266630139112044622335353850919229585308601",
    },
    url: `${CLOB}/midpoint?token_id=42865728742506860386768556888821101266630139112044622335353850919229585308601`,
  },
  {
    name: "price-history",
    operation: "price-history",
    input: {
      token_id:
        "42865728742506860386768556888821101266630139112044622335353850919229585308601",
      interval: "1d",
      fidelity: 60,
    },
    url: `${CLOB}/prices-history?market=42865728742506860386768556888821101266630139112044622335353850919229585308601&interval=1d&fidelity=60`,
  },
];

/** Every list cut to its first entries, and every object of many fields to its first, at any depth. */
function cut(value: unknown): unknown {
  // A short row of plain values is one record (a candle, a price level), not a list to shorten.
  if (
    Array.isArray(value) &&
    value.length <= KEPT_ROW &&
    value.every((entry) => typeof entry !== "object" || entry === null)
  )
    return value;
  if (Array.isArray(value)) return value.slice(0, KEPT_ENTRIES).map(cut);
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value)
        .slice(0, KEPT_FIELDS)
        .map(([name, entry]) => [name, cut(entry)]),
    );
  return value;
}

async function record(recording: Recording) {
  const response = await fetch(recording.url, {
    method: recording.method ?? "GET",
    headers: {
      accept: "application/json",
      ...(recording.body === undefined
        ? {}
        : { "content-type": "application/json" }),
    },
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
    operation: `polymarket/${recording.operation}`,
    recorded_at: new Date().toISOString(),
    cut_from: lengths,
    input: recording.input,
    request: {
      method: recording.method ?? "GET",
      url: recording.url,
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
  const fixture = await record(recording);
  if (fixture.response.status >= 500) {
    console.error(
      `${recording.name}: Polymarket answered ${fixture.response.status}; nothing was written.`,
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
