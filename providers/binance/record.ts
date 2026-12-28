// Records real Binance responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/binance/record.ts
//
// Nothing here needs a key, an account or a cost: the market data address is public. The responses
// are of the market now, so a recording is of one moment, and a list is cut to its first few
// entries (the fixture says how long each was), which keeps the shape and drops the bulk. Request
// headers are not recorded, and of the response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const MARKET = "https://data-api.binance.vision";
// The futures and options are served at their own addresses, which are public for market data.
const FAPI = "https://fapi.binance.com";
const DAPI = "https://dapi.binance.com";
const EAPI = "https://eapi.binance.com";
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
// definition builds, so a definition that drifts from what Binance accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "price",
    operation: "price",
    input: { symbol: "BTCUSDT" },
    url: `${MARKET}/api/v3/ticker/price?symbol=BTCUSDT`,
  },
  {
    name: "price-no-result",
    operation: "price",
    input: { symbol: "ZZZNOPE" },
    url: `${MARKET}/api/v3/ticker/price?symbol=ZZZNOPE`,
  },
  {
    name: "book-ticker",
    operation: "book-ticker",
    input: { symbol: "BTCUSDT" },
    url: `${MARKET}/api/v3/ticker/bookTicker?symbol=BTCUSDT`,
  },
  {
    name: "ticker-24h",
    operation: "ticker-24h",
    input: { symbol: "BTCUSDT" },
    url: `${MARKET}/api/v3/ticker/24hr?symbol=BTCUSDT`,
  },
  {
    name: "depth",
    operation: "depth",
    input: { symbol: "BTCUSDT", limit: 5 },
    url: `${MARKET}/api/v3/depth?symbol=BTCUSDT&limit=5`,
  },
  {
    name: "klines",
    operation: "klines",
    input: { symbol: "BTCUSDT", interval: "1d", limit: 3 },
    url: `${MARKET}/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=3`,
  },
  {
    name: "trades",
    operation: "trades",
    input: { symbol: "BTCUSDT", limit: 3 },
    url: `${MARKET}/api/v3/trades?symbol=BTCUSDT&limit=3`,
  },
  {
    name: "average-price",
    operation: "average-price",
    input: { symbol: "BTCUSDT" },
    url: `${MARKET}/api/v3/avgPrice?symbol=BTCUSDT`,
  },
  {
    name: "symbol-info",
    operation: "symbol-info",
    input: { symbol: "BTCUSDT" },
    url: `${MARKET}/api/v3/exchangeInfo?symbol=BTCUSDT`,
  },
  {
    name: "usds-futures-mark-price",
    operation: "usds-futures-mark-price",
    input: { symbol: "BTCUSDT" },
    url: `${FAPI}/fapi/v1/premiumIndex?symbol=BTCUSDT`,
  },
  {
    name: "usds-futures-funding-rate-history",
    operation: "usds-futures-get-funding-rate-history",
    input: { symbol: "BTCUSDT", limit: 3 },
    url: `${FAPI}/fapi/v1/fundingRate?symbol=BTCUSDT&limit=3`,
  },
  {
    name: "usds-futures-open-interest",
    operation: "usds-futures-open-interest",
    input: { symbol: "BTCUSDT" },
    url: `${FAPI}/fapi/v1/openInterest?symbol=BTCUSDT`,
  },
  {
    name: "usds-futures-open-interest-no-result",
    operation: "usds-futures-open-interest",
    input: { symbol: "ZZZNOPE" },
    url: `${FAPI}/fapi/v1/openInterest?symbol=ZZZNOPE`,
  },
  {
    name: "usds-futures-long-short-ratio",
    operation: "usds-futures-long-short-ratio",
    input: { symbol: "BTCUSDT", period: "1h", limit: 3 },
    url: `${FAPI}/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=1h&limit=3`,
  },
  {
    name: "coin-futures-mark-price",
    operation: "coin-futures-index-price-and-mark-price",
    input: { symbol: "BTCUSD_PERP" },
    url: `${DAPI}/dapi/v1/premiumIndex?symbol=BTCUSD_PERP`,
  },
  {
    name: "options-mark-price",
    operation: "options-option-mark-price",
    input: { symbol: "BTC-261225-100000-C" },
    url: `${EAPI}/eapi/v1/mark?symbol=BTC-261225-100000-C`,
  },
  {
    name: "options-index-price",
    operation: "options-index-price",
    input: { underlying: "BTCUSDT" },
    url: `${EAPI}/eapi/v1/index?underlying=BTCUSDT`,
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
    operation: `binance/${recording.operation}`,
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
      `${recording.name}: Binance answered ${fixture.response.status}; nothing was written.`,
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
