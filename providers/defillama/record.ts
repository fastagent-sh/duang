// Records real DefiLlama responses as fixtures, for the replay check in packages/server/test.
//
//   bun providers/defillama/record.ts
//
// Nothing here needs a key, an account or a cost: the addresses are public. The responses are of
// what DefiLlama has now, so a recording is of one day, and a list is cut to its first few entries
// (the fixture says how long each was), which keeps the shape and drops the bulk. Request headers
// are not recorded, and of the response headers only the content type is.

import { mkdirSync, writeFileSync } from "node:fs";
import { anonymizeRecordings } from "../record";

const API = "https://api.llama.fi";
const COINS = "https://coins.llama.fi";
const STABLECOINS = "https://stablecoins.llama.fi";
const KEPT_ENTRIES = 3;
const KEPT_FIELDS = 12;

interface Recording {
  readonly name: string;
  readonly operation: string;
  readonly input: Record<string, unknown>;
  readonly url: string;
  readonly method?: "POST";
  readonly body?: unknown;
}

// The requests are written out here on purpose: the replay check compares them with what the
// definition builds, so a definition that drifts from what DefiLlama accepted is caught.
const RECORDINGS: readonly Recording[] = [
  {
    name: "chains",
    operation: "chains",
    input: {},
    url: `${API}/v2/chains`,
  },
  {
    name: "chain-tvl-history",
    operation: "chain-tvl-history",
    input: { chain: "Ethereum" },
    url: `${API}/v2/historicalChainTvl/Ethereum`,
  },
  {
    name: "protocol-tvl",
    operation: "protocol-tvl",
    input: { protocol: "aave" },
    url: `${API}/tvl/aave`,
  },
  {
    name: "protocol-tvl-no-result",
    operation: "protocol-tvl",
    input: { protocol: "zzzznoprotocol" },
    url: `${API}/tvl/zzzznoprotocol`,
  },
  {
    name: "stablecoins",
    operation: "stablecoins",
    input: {},
    url: `${STABLECOINS}/stablecoins?includePrices=true`,
  },
  {
    name: "token-prices",
    operation: "token-prices",
    input: {
      coins:
        "coingecko:ethereum,ethereum:0xdAC17F958D2ee523a2206206994597C13D831ec7",
    },
    url: `${COINS}/prices/current/coingecko%3Aethereum%2Cethereum%3A0xdAC17F958D2ee523a2206206994597C13D831ec7`,
  },
  {
    name: "token-prices-no-result",
    operation: "token-prices",
    input: { coins: "coingecko:zzznocoin" },
    url: `${COINS}/prices/current/coingecko%3Azzznocoin`,
  },
  {
    name: "token-price-history",
    operation: "token-price-history",
    input: { timestamp: 1700000000, coins: "coingecko:ethereum" },
    url: `${COINS}/prices/historical/1700000000/coingecko%3Aethereum`,
  },
  {
    name: "token-price-chart",
    operation: "token-price-chart",
    input: { coins: "coingecko:ethereum", span: 3, period: "1d" },
    url: `${COINS}/chart/coingecko%3Aethereum?span=3&period=1d`,
  },
  {
    name: "chain-tvl-history-all",
    operation: "chain-tvl-history-all",
    input: {},
    url: `${API}/v2/historicalChainTvl`,
  },
  {
    name: "block",
    operation: "block",
    input: { chain: "ethereum", timestamp: 1603964988 },
    url: `${COINS}/block/ethereum/1603964988`,
  },
  {
    name: "percentage",
    operation: "percentage",
    input: { coins: "coingecko:ethereum" },
    url: `${COINS}/percentage/coingecko%3Aethereum`,
  },
  {
    name: "prices-first",
    operation: "prices-first",
    input: { coins: "coingecko:ethereum" },
    url: `${COINS}/prices/first/coingecko%3Aethereum`,
  },
  {
    name: "stablecoinchains",
    operation: "stablecoinchains",
    input: {},
    url: `${STABLECOINS}/stablecoinchains`,
  },
  {
    name: "stablecoincharts",
    operation: "stablecoincharts",
    input: { chain: "Ethereum" },
    url: `${STABLECOINS}/stablecoincharts/Ethereum`,
  },
  {
    name: "pool-chart",
    operation: "pool-chart",
    input: { pool: "747c1d2a-c668-4682-b9f9-296708a3dd90" },
    url: `https://yields.llama.fi/chart/747c1d2a-c668-4682-b9f9-296708a3dd90`,
  },
  {
    name: "overview-open-interest",
    operation: "overview-open-interest",
    input: {},
    url: `${API}/overview/open-interest?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`,
  },
  {
    name: "summary-fees",
    operation: "summary-fees",
    input: { protocol: "derive" },
    url: `${API}/summary/fees/derive`,
  },
  {
    name: "summary-fees-no-result",
    operation: "summary-fees",
    input: { protocol: "zzzznoprotocol" },
    url: `${API}/summary/fees/zzzznoprotocol`,
  },
];

/** Every list cut to its first entries, and every object of many fields to its first, at any depth. */
function cut(value: unknown): unknown {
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
    operation: `defillama/${recording.operation}`,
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
      `${recording.name}: DefiLlama answered ${fixture.response.status}; nothing was written.`,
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
