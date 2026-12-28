// Records real Polymarket Perps responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/polymarket-perps/record.ts
//
// Nothing here needs a key, an account or a cost: the market data of the exchange is public. The responses are of the market now, so a recording is of one day, and a list is cut to its
// first few entries (the fixture says how long each was). Request headers are not recorded, and of
// the response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const PERPS = "https://api.perpetuals.polymarket.com";
const KEPT_ENTRIES = 3;
const KEPT_FIELDS = 12;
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
// definition builds, so a definition that drifts from what Polymarket Perps accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "tickers",
    operation: "tickers",
    input: {},
    url: `${PERPS}/v1/info/tickers`,
  },
  {
    name: "instruments",
    operation: "instruments",
    input: { instrument_type: "perpetual" },
    url: `${PERPS}/v1/info/instruments?instrument_type=perpetual`,
  },
  {
    name: "book",
    operation: "book",
    input: { instrument_id: 1, depth: 10 },
    url: `${PERPS}/v1/info/book?instrument_id=1&depth=10`,
  },
  {
    name: "klines",
    operation: "klines",
    input: { instrument_id: 1, interval: "1h", start_timestamp: 1794400000000 },
    url: `${PERPS}/v1/info/klines?instrument_id=1&interval=1h&start_timestamp=1794400000000`,
  },
  {
    name: "funding-history",
    operation: "funding-history",
    input: { instrument_id: 1 },
    url: `${PERPS}/v1/info/funding?instrument_id=1`,
  },
  {
    name: "index",
    operation: "index",
    input: { asset: "SP500" },
    url: `${PERPS}/v1/info/index?asset=SP500`,
  },
  {
    name: "index-no-result",
    operation: "index",
    input: { asset: "NOSUCHASSET" },
    url: `${PERPS}/v1/info/index?asset=NOSUCHASSET`,
  },
  {
    name: "leaderboard",
    operation: "leaderboard",
    input: { limit: 3 },
    url: `${PERPS}/v1/info/leaderboard?limit=3`,
  },
  {
    name: "fees",
    operation: "fees",
    input: {},
    url: `${PERPS}/v1/info/fees`,
  },
  {
    name: "public-portfolio-no-result",
    operation: "public-portfolio",
    input: { address: "0x958bdb8aa30b8e5bd1fe4ee071f309c84e97f826" },
    url: `${PERPS}/v1/info/portfolio?address=0x958bdb8aa30b8e5bd1fe4ee071f309c84e97f826`,
  },
  {
    name: "registered",
    operation: "registered",
    input: { address: "0x958bdb8aa30b8e5bd1fe4ee071f309c84e97f826" },
    url: `${PERPS}/v1/info/registered?address=0x958bdb8aa30b8e5bd1fe4ee071f309c84e97f826`,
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
    operation: `polymarket-perps/${recording.operation}`,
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
      `${recording.name}: Polymarket Perps answered ${fixture.response.status}; nothing was written.`,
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
