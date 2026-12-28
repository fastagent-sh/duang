import type { ProviderDefinition } from "@duang-ai/engine/definition";
import { sampleOf } from "../sample";
import fundingFixture from "./fixtures/funding-history.json" with {
  type: "json",
};
import leaderboardFixture from "./fixtures/leaderboard.json" with {
  type: "json",
};
import tickersFixture from "./fixtures/tickers.json" with { type: "json" };
import { info } from "./generated/info";
import { logo } from "./logo";
import { operationOf, PERPS } from "./shared";

// Polymarket Perps is Polymarket's exchange for perpetual futures, quoted in pUSD: indexes, equities
// and commodities (`SP500-USD`, `GOLD-USD`). What it serves to anyone, with no key, is offered here:
// the instruments and their prices, order books, candles, funding, trades, the exchange's rules and
// fees, the public record of an account (its portfolio and fills, by address), and leaderboards and
// trading competitions. Every operation is `anonymous` and free. The operations are written by
// generate.ts from Polymarket's OpenAPI document (see it for what is left out).
//
// Not here: trading, and reading a private account. They take credentials that are made with a
// wallet's signature, expire after a week, and move funds; and the WebSocket API.
//
// Checked against recorded responses (fixtures/, recorded with record.ts). The exchange answers
// what it does not have with a 400 and `{ "status": "err", "error": "... not found" }`, which is the
// miss. Prices and sizes are strings, and timestamps are in milliseconds. Polymarket does not allow
// order placement from some countries (its page on geographic restrictions lists them); market data
// is read from anywhere.
export const polymarketPerps: ProviderDefinition = {
  name: "polymarket-perps",
  meta: {
    title: "Polymarket Perps",
    topics: ["crypto", "stocks"],
    kind: "data",
    logo,
    summary:
      "Prices, order books and funding of Polymarket's perpetual futures, read with no key.",
    homepage: "https://polymarket.com",
    documentation: "https://docs.polymarket.com/api-reference/perps/overview",
    ask: [
      {
        say: "What are the perpetual futures on Polymarket trading at now?",
        operation: "tickers",
        sample: sampleOf(tickersFixture),
        reply:
          "| Symbol | Last price | Mark price | Funding rate |\n|---|---|---|---|\n| **SP500-USD** | 7,584.2 | 7,584.1 | 0.00000625 |\n| **GOLD-USD** | 3,982.7 | 3,981.2 | 0.00001362 |",
      },
      {
        say: "What has the funding rate of the S&P 500 perpetual been?",
        operation: "funding-history",
        sample: sampleOf(fundingFixture),
        reply:
          "Recent hourly funding rates for **SP500-USD**: `0.00000625`, `0.00000433`, and `0.00000625`.\n\nPositive funding means longs pay shorts. Want me to check the current mark price and open interest?",
      },
      {
        say: "Who are the most profitable traders on Polymarket Perps today?",
        operation: "leaderboard",
        sample: sampleOf(leaderboardFixture),
        reply:
          "Top traders by daily PnL (out of 6,315):\n\n1. `0x5Eee...2d6f` — **+$7,681.22** PnL (`0.298%` ROI)\n2. `0x7981...3a77` — **+$6,228.25** PnL (`0.380%` ROI)",
      },
    ],
    limits: [
      "It reads market data and public records only: it does not trade, and it does not read a private account.",
    ],
  },
  hosts: [PERPS],
  headers: { Accept: "application/json" },
  anonymous: true,
  operations: info.map(operationOf),
};
