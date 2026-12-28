import { alchemy } from "@duang-ai/providers/alchemy";
import { binance } from "@duang-ai/providers/binance";
import { coingecko } from "@duang-ai/providers/coingecko";
import { helius } from "@duang-ai/providers/helius";
import { okx } from "@duang-ai/providers/okx";
import { polymarket } from "@duang-ai/providers/polymarket";
import { secEdgar } from "@duang-ai/providers/sec-edgar";
import { surf } from "@duang-ai/providers/surf";
import { yahooFinance } from "@duang-ai/providers/yahoo-finance";
import { expect, test } from "vitest";
import {
  given,
  providerProblemsOf,
  recorded,
  shipping,
} from "./support/provider";

shipping(
  alchemy,
  binance,
  coingecko,
  helius,
  okx,
  polymarket,
  secEdgar,
  surf,
  yahooFinance,
);

// What the market capabilities give, from answers recorded of the providers (providers/*/fixtures),
// and the refusals a mapping makes before anything is sent.

const CAPABILITY = "crypto.wallet.balances";

const EVM = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

const SOLANA = "GQUtvPx89ZNCwmvQqFmH59bJcU8fW8siETpaxod7Aydz";

test("crypto.price gives the price as a number, for the symbol and currency asked", () => {
  for (const [provider, answer, price] of [
    ["binance", recorded("binance", "price").answer, 73934.01],
    ["okx", recorded("okx", "ticker").answer, undefined],
  ] as const) {
    const result = given("crypto.price", provider, { symbol: "BTC" }, answer);
    expect(result.kind, provider).toBe("succeeded");
    expect(result.outputProblems, provider).toEqual([]);
    expect(result.output, provider).toMatchObject({
      symbol: "BTC",
      currency: "USD",
    });
    if (price !== undefined)
      expect(result.output, provider).toMatchObject({ price });
    expect(typeof (result.output as { price: unknown }).price, provider).toBe(
      "number",
    );
  }
});

test("crypto.price is no result for a coin a provider does not list", () => {
  for (const [provider, answer] of [
    ["binance", recorded("binance", "price-no-result").answer],
    ["okx", recorded("okx", "ticker-no-result").answer],
  ] as const)
    expect(
      given("crypto.price", provider, { symbol: "ZZZNOPE" }, answer).kind,
      provider,
    ).toBe("no_result");
});

test("crypto.candles gives the same candles from each provider, the oldest first", () => {
  for (const [provider, answer] of [
    ["binance", recorded("binance", "klines").answer],
    ["okx", recorded("okx", "candles").answer],
    ["yahoo-finance", recorded("yahoo-finance", "chart").answer],
  ] as const) {
    const result = given(
      "crypto.candles",
      provider,
      { symbol: "BTC", limit: 2 },
      answer,
    );
    expect(result.kind, provider).toBe("succeeded");
    expect(result.outputProblems, provider).toEqual([]);
    const candles = (
      result.output as {
        candles: { time: string; open: number; close: number }[];
      }
    ).candles;
    expect(candles.length, provider).toBeGreaterThan(0);
    // `limit` is how many the provider is asked for; the candles it gave are all given.
    expect(
      given("crypto.candles", provider, { symbol: "BTC" }, answer).output,
      provider,
    ).toEqual(result.output);
    const times = candles.map((one) => Date.parse(one.time));
    expect(times.every(Number.isFinite), provider).toBe(true);
    expect(
      [...times].sort((a, b) => a - b),
      provider,
    ).toEqual(times);
    for (const one of candles)
      expect(typeof one.close, provider).toBe("number");
  }
});

test("crypto.candles is no result when a provider has no such market", () => {
  for (const [provider, answer] of [
    ["binance", recorded("binance", "price-no-result").answer],
    ["okx", recorded("okx", "ticker-no-result").answer],
    ["yahoo-finance", recorded("yahoo-finance", "chart-no-result").answer],
  ] as const)
    expect(
      given("crypto.candles", provider, { symbol: "ZZZNOPE" }, answer).kind,
      provider,
    ).toBe("no_result");
});

test("crypto.funding.rate gives the rate as a number and the next settlement as a time", () => {
  const binance = given(
    "crypto.funding.rate",
    "binance",
    { symbol: "BTC" },
    recorded("binance", "usds-futures-mark-price").answer,
  );
  expect(binance.outputProblems).toEqual([]);
  expect(binance.output).toEqual({
    rate: 0.00007737,
    symbol: "BTC",
    next_funding_at: new Date(1794470400000).toISOString(),
  });
  const okx = given(
    "crypto.funding.rate",
    "okx",
    { symbol: "BTC" },
    recorded("okx", "funding-rate").answer,
  );
  expect(okx.outputProblems).toEqual([]);
  expect(okx.output).toEqual({
    rate: 0.0000737158293327,
    symbol: "BTC",
    next_funding_at: new Date(1794412800000).toISOString(),
  });
});

test("crypto.open.interest gives the amount of the coin, and the dollars where the exchange says them", () => {
  const binance = given(
    "crypto.open.interest",
    "binance",
    { symbol: "BTC" },
    recorded("binance", "usds-futures-open-interest").answer,
  );
  expect(binance.outputProblems).toEqual([]);
  expect(binance.output).toEqual({ open_interest: 98137.137, symbol: "BTC" });
  const okx = given(
    "crypto.open.interest",
    "okx",
    { symbol: "BTC" },
    recorded("okx", "open-interest").answer,
  );
  expect(okx.outputProblems).toEqual([]);
  expect(okx.output).toMatchObject({
    open_interest: 35738.524900000157,
    open_interest_usd: 2639651022.9665017,
    symbol: "BTC",
  });
});

test("a coin without a perpetual is no result for both", () => {
  expect(
    given(
      "crypto.open.interest",
      "binance",
      { symbol: "ZZZNOPE" },
      recorded("binance", "usds-futures-open-interest-no-result").answer,
    ).kind,
  ).toBe("no_result");
  expect(
    given(
      "crypto.funding.rate",
      "okx",
      { symbol: "ZZZNOPE" },
      recorded("okx", "ticker-no-result").answer,
    ).kind,
  ).toBe("no_result");
});

test("stocks.search gives Yahoo's quotes with the long name and the exchange", () => {
  const result = given(
    "stocks.search",
    "yahoo-finance",
    { query: "apple", limit: 3 },
    recorded("yahoo-finance", "search").answer,
  );
  expect(result.outputProblems).toEqual([]);
  expect((result.output as { results: unknown[] }).results[0]).toEqual({
    symbol: "AAPL",
    name: "Sample text 10401",
    exchange: "Sample text 16298",
    type: "EQUITY",
  });
});

test("stocks.search gives the SEC's listed companies by ticker, without the ticker in the name, and leaves out a person", () => {
  const result = given(
    "stocks.search",
    "sec-edgar",
    { query: "apple" },
    recorded("sec-edgar", "search-companies").answer,
  );
  expect(result.outputProblems).toEqual([]);
  expect(result.output).toEqual({
    results: [
      { symbol: "AAPL", name: "Sample text 10441" },
      { symbol: "APLE", name: "Sample text 10442" },
    ],
  });
});

test("stocks.search is no result when neither finds a name", () => {
  expect(
    given(
      "stocks.search",
      "yahoo-finance",
      { query: "zzzxqj" },
      recorded("yahoo-finance", "search-no-result").answer,
    ).kind,
  ).toBe("no_result");
  expect(
    given(
      "stocks.search",
      "sec-edgar",
      { query: "zzzxqj" },
      recorded("sec-edgar", "search-companies-no-result").answer,
    ).kind,
  ).toBe("no_result");
});

test("prediction.markets.search gives the markets of the events found, with the outcomes' prices as numbers", () => {
  const result = given(
    "prediction.markets.search",
    "polymarket",
    { query: "fed rate", limit: 2 },
    recorded("polymarket", "search").answer,
  );
  expect(result.outputProblems).toEqual([]);
  expect((result.output as { markets: unknown[] }).markets[0]).toMatchObject({
    question: "Sample text 7350",
    url: "https://polymarket.com/event/another-fed-rate-hike-in-2026",
    outcomes: [
      { label: "Yes", price: 0.9565 },
      { label: "No", price: 0.0435 },
    ],
    closes_at: "2026-12-10T04:59:00.000Z",
    open: true,
  });
});

test("prediction.markets.search is no result when Polymarket finds no event", () => {
  expect(
    given(
      "prediction.markets.search",
      "polymarket",
      { query: "zz" },
      recorded("polymarket", "search-no-result").answer,
    ).kind,
  ).toBe("no_result");
});

test("a provider that does not have the chain says so, and is not asked", () => {
  expect(
    providerProblemsOf(CAPABILITY, "helius", { address: EVM, chain: "base" }),
  ).toEqual(["chain has Solana only"]);
  expect(
    providerProblemsOf(CAPABILITY, "coingecko", {
      address: SOLANA,
      chain: "solana",
    }),
  ).toEqual(["chain has no wallets on solana"]);
  expect(
    providerProblemsOf(CAPABILITY, "surf", {
      address: SOLANA,
      chain: "solana",
    }),
  ).toEqual(["chain gives no value for the tokens of a Solana wallet"]);
});

test("an interval that Yahoo has no candle for is refused, not answered with another", () => {
  expect(
    providerProblemsOf("crypto.candles", "yahoo-finance", {
      symbol: "BTC",
      interval: "4h",
    }),
  ).not.toEqual([]);
});

test("Alchemy serves USD crypto prices and EVM wallet balances, declining non-USD and Solana", () => {
  const price = given(
    "crypto.price",
    "alchemy",
    { symbol: "ETH" },
    recorded("alchemy", "token-prices-by-symbol").answer,
  );
  expect(price.kind).toBe("succeeded");
  expect(price.outputProblems).toEqual([]);
  expect(price.output).toEqual({
    symbol: "ETH",
    currency: "USD",
    price: 2025.51,
  });
  expect(
    providerProblemsOf("crypto.price", "alchemy", {
      symbol: "ETH",
      currency: "EUR",
    }),
  ).not.toEqual([]);

  const balances = given(
    "crypto.wallet.balances",
    "alchemy",
    { address: EVM, chain: "ethereum", limit: 5 },
    recorded("alchemy", "tokens-by-wallet").answer,
  );
  expect(balances.kind).toBe("succeeded");
  expect(balances.outputProblems).toEqual([]);
  const tokens = (
    balances.output as {
      tokens: { token: string; symbol?: string; usd_value?: number }[];
    }
  ).tokens;
  expect(tokens[0]).toMatchObject({ token: "native", symbol: "ETH" });
  expect(tokens[0]?.usd_value).toBeGreaterThan(10_000);
  expect(
    providerProblemsOf(CAPABILITY, "alchemy", {
      address: SOLANA,
      chain: "solana",
    }),
  ).not.toEqual([]);
});
