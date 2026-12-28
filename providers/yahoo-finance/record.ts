// Records real Yahoo Finance responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/yahoo-finance/record.ts
//
// Nothing here needs a key, an account or a cost: these endpoints are the ones Yahoo's own pages
// call. The responses are of the market now, so a recording is of one day, and a list is cut to its
// first few entries (the fixture says how long each was). Request headers are not recorded, and of
// the response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const QUERY = "https://query1.finance.yahoo.com";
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
// definition builds, so a definition that drifts from what Yahoo Finance accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "chart",
    operation: "chart",
    input: { symbol: "AAPL", range: "5d", interval: "1d" },
    url: `${QUERY}/v8/finance/chart/AAPL?range=5d&interval=1d`,
  },
  {
    name: "chart-forex",
    operation: "chart",
    input: { symbol: "USDCNY=X", range: "5d", interval: "1d" },
    url: `${QUERY}/v8/finance/chart/USDCNY%3DX?range=5d&interval=1d`,
  },
  {
    name: "chart-no-result",
    operation: "chart",
    input: { symbol: "ZZZNOSUCH", range: "5d", interval: "1d" },
    url: `${QUERY}/v8/finance/chart/ZZZNOSUCH?range=5d&interval=1d`,
  },
  {
    name: "search",
    operation: "search",
    input: { q: "apple", quotesCount: 3, newsCount: 0 },
    url: `${QUERY}/v1/finance/search?q=apple&quotesCount=3&newsCount=0`,
  },
  {
    name: "search-no-result",
    operation: "search",
    input: { q: "zzqxjkvnomatch9981", quotesCount: 3, newsCount: 0 },
    url: `${QUERY}/v1/finance/search?q=zzqxjkvnomatch9981&quotesCount=3&newsCount=0`,
  },
  {
    name: "trending",
    operation: "trending",
    input: { region: "US", count: 5 },
    url: `${QUERY}/v1/finance/trending/US?count=5`,
  },
  {
    name: "spark",
    operation: "spark",
    input: { symbols: "AAPL,MSFT", range: "5d", interval: "1d" },
    url: `${QUERY}/v8/finance/spark?symbols=AAPL%2CMSFT&range=5d&interval=1d`,
  },
  {
    name: "spark-no-result",
    operation: "spark",
    input: { symbols: "ZZZNOPE", range: "5d", interval: "1d" },
    url: `${QUERY}/v8/finance/spark?symbols=ZZZNOPE&range=5d&interval=1d`,
  },
  {
    name: "screener",
    operation: "screener",
    input: { scrIds: "day_gainers", count: 3 },
    url: `${QUERY}/v1/finance/screener/predefined/saved?scrIds=day_gainers&count=3`,
  },
  {
    name: "screener-no-result",
    operation: "screener",
    input: { scrIds: "no_such_screen", count: 3 },
    url: `${QUERY}/v1/finance/screener/predefined/saved?scrIds=no_such_screen&count=3`,
  },
  {
    name: "fundamentals",
    operation: "fundamentals",
    input: {
      symbol: "AAPL",
      type: "annualTotalRevenue,annualNetIncome",
      period1: 1577836800,
      period2: 1735689600,
    },
    url: `${QUERY}/ws/fundamentals-timeseries/v1/finance/timeseries/AAPL?type=annualTotalRevenue%2CannualNetIncome&period1=1577836800&period2=1735689600`,
  },
  {
    name: "fundamentals-no-result",
    operation: "fundamentals",
    input: {
      symbol: "ZZZNOPE",
      type: "annualTotalRevenue",
      period1: 1577836800,
      period2: 1735689600,
    },
    url: `${QUERY}/ws/fundamentals-timeseries/v1/finance/timeseries/ZZZNOPE?type=annualTotalRevenue&period1=1577836800&period2=1735689600`,
  },
  {
    name: "recommendations",
    operation: "recommendations",
    input: { symbols: "AAPL" },
    url: `${QUERY}/v6/finance/recommendationsbysymbol/AAPL`,
  },
  {
    name: "recommendations-no-result",
    operation: "recommendations",
    input: { symbols: "ZZZNOPE" },
    url: `${QUERY}/v6/finance/recommendationsbysymbol/ZZZNOPE`,
  },
  {
    name: "market-summary",
    operation: "market-summary",
    input: { region: "US" },
    url: `${QUERY}/v6/finance/quote/marketSummary?region=US`,
  },
  {
    name: "lookup",
    operation: "lookup",
    input: { query: "apple", type: "equity", count: 3 },
    url: `${QUERY}/v1/finance/lookup?query=apple&type=equity&count=3`,
  },
  {
    name: "lookup-no-result",
    operation: "lookup",
    input: { query: "zzqxnone", type: "all", count: 3 },
    url: `${QUERY}/v1/finance/lookup?query=zzqxnone&type=all&count=3`,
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
    operation: `yahoo-finance/${recording.operation}`,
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
      `${recording.name}: Yahoo Finance answered ${fixture.response.status}; nothing was written.`,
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
