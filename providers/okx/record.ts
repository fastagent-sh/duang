// Records real OKX responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/okx/record.ts
//
// Nothing here needs a key, an account or a cost: the market data endpoints are public. The
// responses are of the market now, so a recording is of one moment, and a list is cut to its first
// few entries (the fixture says how long each was), which keeps the shape and drops the bulk.
// Request headers are not recorded, and of the response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const OKX = "https://www.okx.com";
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
// definition builds, so a definition that drifts from what OKX accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "ticker",
    operation: "ticker",
    input: { instrument: "BTC-USDT" },
    url: `${OKX}/api/v5/market/ticker?instId=BTC-USDT`,
  },
  {
    name: "ticker-no-result",
    operation: "ticker",
    input: { instrument: "ZZZ-NOPE" },
    url: `${OKX}/api/v5/market/ticker?instId=ZZZ-NOPE`,
  },
  {
    name: "order-book",
    operation: "order-book",
    input: { instrument: "BTC-USDT", depth: 3 },
    url: `${OKX}/api/v5/market/books?instId=BTC-USDT&sz=3`,
  },
  {
    name: "candles",
    operation: "candles",
    input: { instrument: "BTC-USDT", bar: "1D", limit: 3 },
    url: `${OKX}/api/v5/market/candles?instId=BTC-USDT&bar=1D&limit=3`,
  },
  {
    name: "trades",
    operation: "trades",
    input: { instrument: "BTC-USDT", limit: 3 },
    url: `${OKX}/api/v5/market/trades?instId=BTC-USDT&limit=3`,
  },
  {
    name: "instruments",
    operation: "instruments",
    input: { type: "SPOT", instrument: "BTC-USDT" },
    url: `${OKX}/api/v5/public/instruments?instType=SPOT&instId=BTC-USDT`,
  },
  {
    name: "funding-rate",
    operation: "funding-rate",
    input: { instrument: "BTC-USDT-SWAP" },
    url: `${OKX}/api/v5/public/funding-rate?instId=BTC-USDT-SWAP`,
  },
  {
    name: "open-interest",
    operation: "open-interest",
    input: { type: "SWAP", instrument: "BTC-USDT-SWAP" },
    url: `${OKX}/api/v5/public/open-interest?instType=SWAP&instId=BTC-USDT-SWAP`,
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
    operation: `okx/${recording.operation}`,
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
      `${recording.name}: OKX answered ${fixture.response.status}; nothing was written.`,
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
