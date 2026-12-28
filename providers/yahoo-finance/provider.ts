import {
  at,
  type NoResultRule,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import { serving } from "../serve";
import chartFixture from "./fixtures/chart.json" with { type: "json" };
import forexFixture from "./fixtures/chart-forex.json" with { type: "json" };
import searchFixture from "./fixtures/search.json" with { type: "json" };
import { logo } from "./logo";
import { SERVES } from "./serves";

// Yahoo Finance's quotes and price history for stocks, funds, indexes, currencies, commodities and
// crypto, from the two endpoints that Yahoo's own pages call. There is no key to connect and every
// operation is `anonymous` and free.
//
// This is not a supported API. Yahoo publishes no terms for it, its terms of service limit the data
// to personal use, and it has changed without notice before and may again, so a team should
// not build a product that resells it on this. It also answers a request from an address that
// has asked too much with a 429 and a web page, which is refused as content duang does not read.
//
// Checked against recorded responses (fixtures/, recorded with record.ts). A symbol it does not
// have is a 404 with `chart.error.code` of `Not Found` (with `chart.result` null). A search with
// no match has an empty `quotes`. Not here: `/v7/finance/quote` and `quoteSummary`, which answer
// 401 unless the request carries a cookie and a crumb from a browser session, and the news and
// the screeners.
const QUERY = "https://query1.finance.yahoo.com";

const meta = (summary: string, description: string, notes?: string[]) => ({
  summary,
  description,
  ...(notes === undefined ? {} : { notes }),
});

const symbol = {
  type: "string",
  pattern: "^[A-Za-z0-9^=.-]{1,30}$",
} as const;

const chart: OperationDefinition = {
  name: "chart",
  meta: meta(
    "The price of a stock, fund, index, currency or coin now, and its history.",
    "Returns `chart.result`, a list of one: `meta` (the `currency`, `exchangeName`, `instrumentType`, `regularMarketPrice` and its `regularMarketTime`, the day's and the 52-week high and low, `previousClose` and `chartPreviousClose`) and, in parallel lists, `timestamp` (Unix seconds) and `indicators.quote[0]` with the `open`, `high`, `low`, `close` and `volume` of each. `symbol` is Yahoo's: `AAPL`, `TSLA`, `^GSPC` (S&P 500), `BTC-USD`, `USDCNY=X` (a currency pair), `GC=F` (gold futures), `0700.HK` (a stock on another exchange). `range` is how far back (`1d`, `5d`, `1mo`, `3mo`, `6mo`, `1y`, `2y`, `5y`, `10y`, `ytd` or `max`), or give `period1` and `period2` (Unix seconds); `interval` is the length of a bar. A symbol Yahoo does not have is not an error: the call ends with no result.",
    [
      "Not every interval goes with every range: minute bars reach back 7 days at most (30 for `5m` and longer), and an `interval` Yahoo refuses with a range is a 400.",
      "A price can be delayed by 15 minutes or more, depending on the exchange.",
    ],
  ),
  examples: [
    {
      input: {
        path: { symbol: "AAPL" },
        query: { range: "5d", interval: "1d" },
      },
    },
    {
      input: {
        path: { symbol: "USDCNY=X" },
        query: { range: "1mo", interval: "1d" },
      },
    },
    {
      input: {
        path: { symbol: "^GSPC" },
        query: { range: "1y", interval: "1wk" },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: { symbol: symbol },
    query: {
      range: {
        enum: [
          "1d",
          "5d",
          "1mo",
          "3mo",
          "6mo",
          "1y",
          "2y",
          "5y",
          "10y",
          "ytd",
          "max",
        ],
      },
      interval: {
        enum: [
          "1m",
          "2m",
          "5m",
          "15m",
          "30m",
          "60m",
          "90m",
          "1h",
          "1d",
          "5d",
          "1wk",
          "1mo",
          "3mo",
        ],
      },
      period1: { type: "integer", minimum: 0 },
      period2: { type: "integer", minimum: 0 },
      events: {
        type: "string",
        pattern: "^(div|split|earn)(\\|(div|split|earn))*$",
      },
      includePrePost: { type: "boolean" },
    },
  }),
  noResult: {
    when: ({ response }) =>
      response.status === 404 &&
      at(response.body, "chart", "error", "code") === "Not Found",
  },
  output: {
    type: "object",
    properties: {
      chart: {
        type: "object",
        properties: {
          result: {
            type: "array",
            items: {
              type: "object",
              properties: { meta: { type: "object" } },
              required: ["meta"],
            },
          },
        },
        required: ["result"],
      },
    },
    required: ["chart"],
  },
  request: {
    baseUrl: QUERY,
    method: "GET",
    path: "/v8/finance/chart/{symbol}",
  },
};

const search: OperationDefinition = {
  name: "search",
  meta: meta(
    "Find the symbol of a company, fund, index, currency or coin by its name.",
    "Returns `quotes`, the matches best first, each with its `symbol`, `shortname` and `longname`, `quoteType` (`EQUITY`, `ETF`, `INDEX`, `CURRENCY`, `CRYPTOCURRENCY`, `FUTURE`, `MUTUALFUND`), `exchDisp` (the exchange) and, for a company, `sector` and `industry`. `q` is a name or part of a symbol. `quotesCount` is how many, up to 20. News comes back too unless `newsCount` is 0. Use the `symbol` in `chart`. A query that matches nothing is not an error: the call ends with no result.",
  ),
  examples: [
    { input: { query: { q: "apple", quotesCount: 5, newsCount: 0 } } },
    { input: { query: { q: "bitcoin", quotesCount: 5, newsCount: 0 } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      q: { type: "string", minLength: 1, maxLength: 100 },
      quotesCount: { type: "integer", minimum: 1, maximum: 20 },
      newsCount: { type: "integer", minimum: 0, maximum: 20 },
    },
    required: ["q"],
  }),
  noResult: {
    when: ({ response }) => {
      const quotes = at(response.body, "quotes");
      return (
        response.status === 200 && Array.isArray(quotes) && quotes.length === 0
      );
    },
  },
  output: {
    type: "object",
    properties: {
      quotes: {
        type: "array",
        items: {
          type: "object",
          properties: { symbol: { type: "string" } },
          required: ["symbol"],
        },
      },
    },
    required: ["quotes"],
  },
  request: {
    baseUrl: QUERY,
    method: "GET",
    path: "/v1/finance/search",
  },
};

/** A 404 that Yahoo answers with an error whose code is `Not Found`, under the name of the answer. */
const notFound = (name: string): NoResultRule => ({
  when: ({ response }) =>
    response.status === 404 &&
    at(response.body, name, "error", "code") === "Not Found",
});

/** A list that is empty, under the names that Yahoo nests it in. */
const emptyUnder = (...path: (string | number)[]): NoResultRule => ({
  when: ({ response }) => {
    const found = at(response.body, ...path);
    return (
      response.status === 200 && Array.isArray(found) && found.length === 0
    );
  },
});

const region = { type: "string", pattern: "^[A-Z]{2}$" } as const;
const symbols = {
  type: "string",
  pattern: "^[A-Za-z0-9^=.-]{1,30}(,[A-Za-z0-9^=.-]{1,30}){0,19}$",
} as const;

const trending: OperationDefinition = {
  name: "trending",
  meta: meta(
    "The symbols that are trending on Yahoo Finance in a country.",
    "Returns `finance.result[0].quotes`: the symbols that people are looking at most now in `region` (`US`, `GB`, `DE`, `JP`, `HK` and the rest), best first. `count` is how many, up to 25. It gives only the symbols: read each with `chart`. A region it has none for is not an error: the call ends with no result.",
  ),
  examples: [{ input: { path: { region: "US" }, query: { count: 5 } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: { region: region },
    query: { count: { type: "integer", minimum: 1, maximum: 25 } },
  }),
  noResult: emptyUnder("finance", "result"),
  output: {
    type: "object",
    properties: { finance: { type: "object" } },
    required: ["finance"],
  },
  request: {
    baseUrl: QUERY,
    method: "GET",
    path: "/v1/finance/trending/{region}",
  },
};

const spark: OperationDefinition = {
  name: "spark",
  meta: meta(
    "The recent closing prices of up to 20 symbols at once, for small charts.",
    "Returns an object with a key for each symbol: its `timestamp` and `close` lists (in parallel), `symbol`, `previousClose`, `chartPreviousClose` and `dataGranularity`. `symbols` are joined by commas. `range` is how far back (`1d`, `5d`, `1mo`, `3mo`, `6mo`, `1y`, `5y`, `max`) and `interval` the length of a bar. It is the cheap way to compare many symbols, where `chart` reads one in full. Symbols that Yahoo has none of are left out, and when none is known the call ends with no result.",
  ),
  examples: [
    {
      input: {
        query: { symbols: "AAPL,MSFT,NVDA", range: "5d", interval: "1d" },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      symbols: symbols,
      range: {
        enum: [
          "1d",
          "5d",
          "1mo",
          "3mo",
          "6mo",
          "1y",
          "2y",
          "5y",
          "10y",
          "ytd",
          "max",
        ],
      },
      interval: {
        enum: ["1m", "5m", "15m", "30m", "60m", "1d", "5d", "1wk", "1mo"],
      },
    },
    required: ["symbols"],
  }),
  noResult: notFound("spark"),
  output: { type: "object" },
  request: {
    baseUrl: QUERY,
    method: "GET",
    path: "/v8/finance/spark",
  },
};

const screener: OperationDefinition = {
  name: "screener",
  meta: meta(
    "Stocks or funds from one of Yahoo's ready-made screens, such as the day's gainers.",
    "Returns `finance.result[0]`: the screen's `title`, `description` and `total`, and `quotes`, the matches with their `symbol`, `shortName`, `regularMarketPrice`, `regularMarketChangePercent`, `regularMarketVolume` and `marketCap`. `scrIds` is the screen: `day_gainers`, `day_losers`, `most_actives`, `most_shorted_stocks`, `small_cap_gainers`, `growth_technology_stocks`, `undervalued_growth_stocks`, `undervalued_large_caps`, `aggressive_small_caps` for stocks, and `top_mutual_funds`, `solid_large_growth_funds`, `portfolio_anchors` for funds. `count` is up to 250 and `start` skips that many. A screen it has no record of is not an error: the call ends with no result.",
  ),
  examples: [{ input: { query: { scrIds: "day_gainers", count: 5 } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      scrIds: { type: "string", pattern: "^[a-z_]{1,60}$" },
      count: { type: "integer", minimum: 1, maximum: 250 },
      start: { type: "integer", minimum: 0 },
    },
    required: ["scrIds"],
  }),
  noResult: notFound("finance"),
  output: {
    type: "object",
    properties: { finance: { type: "object" } },
    required: ["finance"],
  },
  request: {
    baseUrl: QUERY,
    method: "GET",
    path: "/v1/finance/screener/predefined/saved",
  },
};

const TYPE = "(?:annual|quarterly|trailing)[A-Za-z0-9]+";
const fundamentals: OperationDefinition = {
  name: "fundamentals",
  meta: meta(
    "A company's reported figures over time: revenue, income, assets, cash flow and the rest.",
    "Returns `timeseries.result`: for each `type` asked for, a list under its own name (`annualTotalRevenue`) of `asOfDate`, `periodType` (`12M`, `3M`), `currencyCode` and `reportedValue` (`raw`, `fmt`). A `type` is a period (`annual`, `quarterly` or `trailing`) and a figure, such as `annualTotalRevenue`, `quarterlyNetIncome`, `annualTotalAssets`, `annualFreeCashFlow`, `quarterlyBasicEPS`, `trailingPeRatio` or `annualOperatingIncome`; several are joined by commas. `period1` and `period2` (Unix seconds) cut the dates. A symbol with no such figures has no list for the type, and the call ends with no result.",
    [
      "Yahoo has several hundred figures; one that it does not have is left out of the answer and is not an error.",
    ],
  ),
  examples: [
    {
      input: {
        path: { symbol: "AAPL" },
        query: {
          type: "annualTotalRevenue,annualNetIncome",
          period1: 1577836800,
          period2: 1735689600,
        },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: { symbol: symbol },
    query: {
      type: {
        type: "string",
        pattern: `^${TYPE}(,${TYPE}){0,19}$`,
      },
      period1: { type: "integer", minimum: 0 },
      period2: { type: "integer", minimum: 0 },
    },
    required: ["type", "period1", "period2"],
  }),
  noResult: {
    when: ({ response }) => {
      const first = at(response.body, "timeseries", "result", 0);
      return (
        response.status === 200 &&
        typeof first === "object" &&
        first !== null &&
        at(first, "timestamp") === undefined
      );
    },
  },
  output: {
    type: "object",
    properties: { timeseries: { type: "object" } },
    required: ["timeseries"],
  },
  request: {
    baseUrl: QUERY,
    method: "GET",
    path: "/ws/fundamentals-timeseries/v1/finance/timeseries/{symbol}",
  },
};

const recommendations: OperationDefinition = {
  name: "recommendations",
  meta: meta(
    "The symbols that people look at together with these ones.",
    "Returns `finance.result`, a list with an entry for each symbol asked, with `recommendedSymbols`: other symbols, each with a `score` for how often they are looked at together, best first. `symbols` are joined by commas. A symbol Yahoo has none for is not an error: the call ends with no result.",
  ),
  examples: [{ input: { path: { symbols: "AAPL" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({ path: { symbols: symbols } }),
  noResult: emptyUnder("finance", "result"),
  output: {
    type: "object",
    properties: { finance: { type: "object" } },
    required: ["finance"],
  },
  request: {
    baseUrl: QUERY,
    method: "GET",
    path: "/v6/finance/recommendationsbysymbol/{symbols}",
  },
};

const marketSummary: OperationDefinition = {
  name: "market-summary",
  meta: meta(
    "The main indexes, currencies and futures of a market, with the day's change.",
    "Returns `marketSummaryResponse.result`: the headline instruments of the region, such as the S&P 500, Dow, Nasdaq, Russell 2000, VIX, gold, oil, the 10-year yield and the euro for `US`, each with its `symbol`, `shortName`, `fullExchangeName`, `regularMarketPrice`, `regularMarketChange` and `regularMarketChangePercent` (each as `raw` and `fmt`), and the market's state. `region` is a country code.",
  ),
  examples: [
    { input: { query: { region: "US" } } },
    { input: { query: { region: "GB" } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      region: region,
      lang: { type: "string", pattern: "^[a-z]{2}-[A-Z]{2}$" },
    },
    required: ["region"],
  }),
  noResult: emptyUnder("marketSummaryResponse", "result"),
  output: {
    type: "object",
    properties: { marketSummaryResponse: { type: "object" } },
    required: ["marketSummaryResponse"],
  },
  request: {
    baseUrl: QUERY,
    method: "GET",
    path: "/v6/finance/quote/marketSummary",
  },
};

const lookup: OperationDefinition = {
  name: "lookup",
  meta: meta(
    "Find a symbol by name, narrowed to a kind of instrument, with the price now.",
    "Returns `finance.result[0].documents`: the matches, each with its `symbol`, `shortName`, `quoteType`, `exchange`, `industryName` and the price and the day's change as `raw` and `fmt`. `query` is a name or part of a symbol, and `type` narrows to `equity`, `etf`, `mutualfund`, `index`, `future`, `currency` or `cryptocurrency`, or `all`. `count` is up to 100. Where `search` returns a mix of matches and news, this returns the instruments with prices. A query that matches nothing is not an error: the call ends with no result.",
  ),
  examples: [
    { input: { query: { query: "apple", type: "equity", count: 5 } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    query: {
      query: { type: "string", minLength: 1, maxLength: 100 },
      type: {
        enum: [
          "all",
          "equity",
          "etf",
          "mutualfund",
          "index",
          "future",
          "currency",
          "cryptocurrency",
        ],
      },
      count: { type: "integer", minimum: 1, maximum: 100 },
      start: { type: "integer", minimum: 0 },
    },
    required: ["query"],
  }),
  noResult: emptyUnder("finance", "result", 0, "documents"),
  output: {
    type: "object",
    properties: { finance: { type: "object" } },
    required: ["finance"],
  },
  request: {
    baseUrl: QUERY,
    method: "GET",
    path: "/v1/finance/lookup",
  },
};

const base: ProviderDefinition = {
  name: "yahoo-finance",
  meta: {
    title: "Yahoo Finance",
    topics: ["stocks", "crypto"],
    kind: "data",
    logo,
    summary:
      "Stock, index, currency and crypto prices and history, from Yahoo.",
    homepage: "https://finance.yahoo.com",
    ask: [
      {
        say: "How has Apple's stock done over the last five days?",
        operation: "chart",
        sample: sampleOf(chartFixture),
        reply:
          "**Apple (`AAPL`)** over the last five days: closed at **$348.51** (down from $349.51, with a low of $342.37 and a high of $350.69).",
      },
      {
        say: "What is the dollar worth in yuan, and how has it moved this week?",
        operation: "chart",
        sample: sampleOf(forexFixture),
        reply:
          "**USD/CNY (`USDCNY=X`)** is at **6.6582 CNY**, down from 6.6731 earlier in the week (peaking at 6.6880).",
      },
      {
        say: "What is the stock symbol of Apple?",
        operation: "search",
        sample: sampleOf(searchFixture),
        reply:
          "Apple Inc. trades under the ticker **AAPL** on NASDAQ (`NMS`).\n\nRelated derivatives in the search results include `SAAPL=F` and `TAAPL=F` on CME. Want me to pull its recent price chart?",
      },
    ],
    limits: [
      "It is not a supported API: Yahoo may change or block it, and its terms limit the data to personal use.",
      "It gives prices, history and a few reported figures, not the quote summary, options chains or analyst estimates that Yahoo's pages show: those need a cookie and a crumb from a browser session.",
    ],
  },
  hosts: [QUERY],
  headers: { Accept: "application/json" },
  anonymous: true,
  operations: [
    chart,
    search,
    lookup,
    trending,
    spark,
    screener,
    fundamentals,
    recommendations,
    marketSummary,
  ],
};

export const yahooFinance: ProviderDefinition = {
  ...base,
  operations: serving(base.operations, SERVES),
};
