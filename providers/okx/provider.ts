import {
  at,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { serving } from "../serve";
import candlesFixture from "./fixtures/candles.json" with { type: "json" };
import fundingFixture from "./fixtures/funding-rate.json" with { type: "json" };
import tickerFixture from "./fixtures/ticker.json" with { type: "json" };
import { generated } from "./generated";
import { logo } from "./logo";
import { SERVES } from "./serves";
import { failure, noData, OKX, operationOf } from "./shared";

// OKX: market data with no key, and an account's trading, funding, earn, bots and the rest of
// what its v5 REST API serves, with the team's own API key, secret and passphrase. The first seven
// operations below are written by hand, to say what a person asks with; the rest are written by
// generate.ts (see it for where they come from and what is left out).
//
// A request that needs an account is signed: four headers, the signature a base64 HMAC-SHA256 of
// the time, the method, the path with its query and the body (see `Injection` in the engine). Each
// operation says whether it needs the key, so the market data and a team's own account are served
// by one provider and the first of them still goes out with no key.
//
// Checked: the market data against recorded responses (fixtures/, recorded with record.ts), every
// other operation that needs no key against OKX itself, and the signature against the example OKX
// documents. No request that needs an account has been sent to OKX with a real key. OKX answers a
// failure with a 200 and `code` other than "0", with `msg` saying why: 51001 is an instrument it
// does not have, which is the miss, and 50011 is the rate limit. A `data` that is empty under code
// "0" is a miss too. Numbers are strings, as OKX writes them.
//
// Not here: the WebSocket API; what moves assets out of an account or between accounts; and the
// other sites of OKX (the US and the EEA), whose accounts and keys are not this one's.

const meta = (summary: string, description: string, notes?: string[]) => ({
  summary,
  description,
  ...(notes === undefined ? {} : { notes }),
});

const instrument = {
  type: "string",
  pattern: "^[A-Z0-9]+(-[A-Z0-9]+){1,3}$",
  maxLength: 60,
} as const;
const instrumentNote =
  "`instId` is OKX's id of what is traded: a spot pair is `BTC-USDT`, a perpetual swap `BTC-USDT-SWAP`, a future `BTC-USD-250926`.";
const TYPES = ["SPOT", "MARGIN", "SWAP", "FUTURES", "OPTION"] as const;

const output = {
  type: "object",
  properties: { code: { type: "string" }, data: { type: "array" } },
  required: ["code", "data"],
} as const;

const common = {
  effect: "read",
  anonymous: true,
  failure,
  noResult: noData,
  output,
} as const;

const ticker: OperationDefinition = {
  ...common,
  name: "ticker",
  meta: meta(
    "The last price of an instrument, with its best bid and ask and the last 24 hours.",
    `Returns \`data\`, a list of one ticker: \`last\` (the last price) and \`lastSz\`, \`bidPx\` and \`bidSz\`, \`askPx\` and \`askSz\`, \`open24h\`, \`high24h\`, \`low24h\`, \`vol24h\` (in the base currency, or contracts) and \`volCcy24h\` (in the quote currency). ${instrumentNote} An instrument OKX does not have is not an error: the call ends with no result.`,
  ),
  examples: [
    { input: { query: { instId: "BTC-USDT" } } },
    { input: { query: { instId: "ETH-USDT-SWAP" } } },
  ],
  input: parameters({ query: { instId: instrument }, required: ["instId"] }),
  request: {
    baseUrl: OKX,
    method: "GET",
    path: "/api/v5/market/ticker",
  },
};

const orderBook: OperationDefinition = {
  ...common,
  name: "order-book",
  meta: meta(
    "The order book of an instrument: what buyers and sellers offer, by price.",
    `Returns \`data\`, a list of one book with \`bids\` (highest first) and \`asks\` (lowest first), each a list of \`[price, size, "0", orders]\`, and \`ts\`. \`depth\` is how many levels of each side, 1 by default, up to 400. ${instrumentNote}`,
  ),
  examples: [{ input: { query: { instId: "BTC-USDT", sz: 10 } } }],
  input: parameters({
    query: {
      instId: instrument,
      sz: { type: "integer", minimum: 1, maximum: 400 },
    },
    required: ["instId"],
  }),
  request: {
    baseUrl: OKX,
    method: "GET",
    path: "/api/v5/market/books",
  },
};

const candles: OperationDefinition = {
  ...common,
  name: "candles",
  meta: meta(
    "The candles of an instrument: open, high, low, close and volume for each bar.",
    `Returns \`data\`, a list of candles, newest first, each \`[ts, open, high, low, close, volume, volumeCcy, volumeCcyQuote, confirm]\`: \`ts\` in ms, and \`confirm\` "1" for a bar that is closed and "0" for the one still running. \`bar\` is the length of a candle (\`1m\`, \`5m\`, \`1H\`, \`4H\`, \`1D\`, \`1W\`, \`1M\`; the default is \`1m\`). \`limit\` is how many, 100 by default, up to 300. \`after\` gives the candles before that \`ts\` (older), and \`before\` those after it. ${instrumentNote}`,
  ),
  examples: [
    { input: { query: { instId: "BTC-USDT", bar: "1D", limit: 7 } } },
    { input: { query: { instId: "ETH-USDT", bar: "1H", limit: 24 } } },
  ],
  input: parameters({
    query: {
      instId: instrument,
      bar: {
        enum: [
          "1m",
          "3m",
          "5m",
          "15m",
          "30m",
          "1H",
          "2H",
          "4H",
          "6H",
          "12H",
          "1D",
          "2D",
          "3D",
          "1W",
          "1M",
        ],
      },
      limit: { type: "integer", minimum: 1, maximum: 300 },
      after: { type: "string", pattern: "^[0-9]{10,16}$" },
      before: { type: "string", pattern: "^[0-9]{10,16}$" },
    },
    required: ["instId"],
  }),
  // The candles are newest first: the next page is those older than the oldest of this one, until
  // OKX has no more. `before` asks for the other direction, so it is not kept.
  pagination: {
    next: ({ input, response }) => {
      const list = at(response.body, "data");
      if (!Array.isArray(list) || list.length === 0) return null;
      const oldest = at(list, list.length - 1, 0);
      if (typeof oldest !== "string" || oldest === "") return null;
      const { before: _before, ...query } = input.query;
      return { query: { ...query, after: oldest } };
    },
  },
  request: {
    baseUrl: OKX,
    method: "GET",
    path: "/api/v5/market/candles",
  },
};

const trades: OperationDefinition = {
  ...common,
  name: "trades",
  meta: meta(
    "The latest trades of an instrument.",
    `Returns \`data\`, the most recent trades, newest first, each with its \`tradeId\`, \`px\` (price), \`sz\` (size), \`side\` (\`buy\` or \`sell\`, of the taker) and \`ts\` (ms). \`limit\` is how many, 100 by default, up to 500. ${instrumentNote}`,
  ),
  examples: [{ input: { query: { instId: "BTC-USDT", limit: 10 } } }],
  input: parameters({
    query: {
      instId: instrument,
      limit: { type: "integer", minimum: 1, maximum: 500 },
    },
    required: ["instId"],
  }),
  request: {
    baseUrl: OKX,
    method: "GET",
    path: "/api/v5/market/trades",
  },
};

const instruments: OperationDefinition = {
  ...common,
  name: "instruments",
  meta: meta(
    "What an instrument is, and the rules for trading it.",
    `Returns \`data\`, the instruments of one \`type\` (\`SPOT\`, \`MARGIN\`, \`SWAP\`, \`FUTURES\` or \`OPTION\`), each with its \`instId\`, \`state\` (\`live\` when it trades), base and quote currencies, \`tickSz\` (the step of a price), \`lotSz\` (the step of a size) and \`minSz\`; a derivative also has its contract size (\`ctVal\`) and, for a future, its expiry. Give \`instrument\` to ask for one. ${instrumentNote}`,
    [
      "Without `instId` the answer is every instrument of the type, which for `SPOT` or `OPTION` is large.",
    ],
  ),
  examples: [
    { input: { query: { instType: "SPOT", instId: "BTC-USDT" } } },
    { input: { query: { instType: "SWAP", instId: "BTC-USDT-SWAP" } } },
  ],
  input: parameters({
    query: { instType: { enum: [...TYPES] }, instId: instrument },
    required: ["instType"],
  }),
  request: {
    baseUrl: OKX,
    method: "GET",
    path: "/api/v5/public/instruments",
  },
};

const fundingRate: OperationDefinition = {
  ...common,
  name: "funding-rate",
  meta: meta(
    "The funding rate of a perpetual swap: what longs pay shorts, or the reverse.",
    `Returns \`data\`, a list of one entry with \`fundingRate\` (for the period now running), \`nextFundingRate\` (empty when OKX has not set it), \`fundingTime\` and \`nextFundingTime\` (ms) and \`premium\`. A positive rate means longs pay shorts. \`instrument\` is a swap: \`BTC-USDT-SWAP\`.`,
  ),
  examples: [{ input: { query: { instId: "BTC-USDT-SWAP" } } }],
  input: parameters({ query: { instId: instrument }, required: ["instId"] }),
  request: {
    baseUrl: OKX,
    method: "GET",
    path: "/api/v5/public/funding-rate",
  },
};

const openInterest: OperationDefinition = {
  ...common,
  name: "open-interest",
  meta: meta(
    "How many contracts are open on a derivative.",
    `Returns \`data\`, a list of one entry with \`oi\` (open contracts), \`oiCcy\` (in the base currency), \`oiUsd\` and \`ts\` (ms). \`type\` is \`SWAP\`, \`FUTURES\` or \`OPTION\`. ${instrumentNote}`,
  ),
  examples: [
    { input: { query: { instType: "SWAP", instId: "BTC-USDT-SWAP" } } },
  ],
  input: parameters({
    query: {
      instType: { enum: ["SWAP", "FUTURES", "OPTION"] },
      instId: instrument,
    },
    required: ["instType", "instId"],
  }),
  request: {
    baseUrl: OKX,
    method: "GET",
    path: "/api/v5/public/open-interest",
  },
};

const base: ProviderDefinition = {
  name: "okx",
  meta: {
    title: "OKX",
    topics: ["crypto"],
    kind: "data",
    logo,
    summary:
      "Prices, order books, candles and funding rates from OKX with no key, and an account's trading, funding and earn with a key.",
    homepage: "https://www.okx.com",
    documentation: "https://www.okx.com/docs-v5/en/",
    ask: [
      {
        say: "What is Bitcoin trading at on OKX?",
        operation: "ticker",
        sample: sampleOf(tickerFixture),
        reply:
          "## BTC-USDT on OKX (Spot)\n\n| Metric | Value |\n|---|---|\n| **Last price** | **$73,884.20** |\n| **24h open** | $74,307.70 |\n| **24h high / low** | $74,843.40 / $72,727.30 |\n| **Best bid / ask** | $73,887.40 / $73,887.50 |\n| **24h volume** | $740.91M |\n\nBitcoin is slightly below its 24h open, trading near the middle of the day's range.",
      },
      {
        say: "Show me Bitcoin's daily candles on OKX for the last three days.",
        operation: "candles",
        sample: sampleOf(candlesFixture),
        reply:
          "Last three daily **BTC-USDT** candles on OKX:\n\n| Open | High | Low | Close | Volume (BTC) |\n|---|---|---|---|---|\n| $73,205.40 | $74,179.70 | $72,727.30 | $73,884.20 | 5,822.77 |\n| $75,522.90 | $75,540.10 | $72,858.50 | $73,205.40 | 7,705.04 |\n| $76,074.80 | $76,100.00 | $73,500.00 | $75,524.40 | 9,854.15 |",
      },
      {
        say: "What is the funding rate on the Bitcoin perpetual swap?",
        operation: "funding-rate",
        sample: sampleOf(fundingFixture),
        reply:
          "**BTC-USDT-SWAP** current funding rate on OKX: **0.00737%** (`0.0000737158293327`), within `[-0.375%, +0.375%]`.",
      },
    ],
    limits: [
      "Market data needs no key. Everything about an account needs an API key, its secret and its passphrase.",
      "It does not withdraw, transfer between accounts, or make or change the keys of a sub-account.",
      "It serves OKX's global site: a key of its US or EEA site is not one it can use.",
    ],
    keySource: {
      url: "https://www.okx.com/account/my-api",
      steps: [
        "Create an API key and give it a passphrase: OKX asks for it with every request.",
        "Give it only the permissions that are needed, and leave withdrawals off.",
        "Restrict it to the address duang's calls come from.",
        "Copy the API key, the secret and the passphrase: the secret is shown once.",
      ],
    },
  },
  hosts: [OKX],
  headers: { Accept: "application/json" },
  auth: { fields: ["key", "secret", "passphrase"] },
  operations: [
    ...[
      [ticker, "Market data"],
      [orderBook, "Market data"],
      [candles, "Market data"],
      [trades, "Market data"],
      [instruments, "Public data"],
      [fundingRate, "Public data"],
      [openInterest, "Public data"],
    ].map(([operation, group]) => ({
      ...(operation as OperationDefinition),
      meta: {
        ...(operation as OperationDefinition).meta,
        group: group as string,
      },
    })),
    ...generated.map(operationOf),
  ],
};

export const okx: ProviderDefinition = {
  ...base,
  operations: serving(base.operations, SERVES),
};
