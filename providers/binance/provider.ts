import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { sampleOf } from "../sample";
import { paged, serving } from "../serve";
import klinesFixture from "./fixtures/klines.json" with { type: "json" };
import priceFixture from "./fixtures/price.json" with { type: "json" };
import ticker24hFixture from "./fixtures/ticker-24h.json" with { type: "json" };
import { generated } from "./generated";
import { logo } from "./logo";
import { SERVES } from "./serves";
import { API, failure, MARKET, operationOf } from "./shared";

// The addresses that the products with one of their own are served at.
const OWN_ADDRESSES = [
  "https://fapi.binance.com",
  "https://dapi.binance.com",
  "https://eapi.binance.com",
  "https://papi.binance.com",
  "https://www.binance.com",
];

// Binance: market data with no key, and an account's spot trading, wallet, margin, earn, loans and
// the rest of what is served from `api.binance.com`, with the team's own API key and secret. The
// USDⓈ-M and COIN-M futures, the options, the portfolio margin and Alpha are served from addresses
// of their own (`OWN_ADDRESSES`), with the same key and the same signature, and the market data of
// each needs no key. Their operations are named after the product (`usds-futures-mark-price`).
// Alpha's answers are of its own kind (a 200 with `success: false`) and are not recorded.
// The operations are written by generate.ts (see it for where they come from and what is left
// out). That the market data is read with no key is the first thing this was made for; what a
// key adds is every other operation here.
//
// A request that needs an account is signed: Binance asks for the key in a header, the time in the
// query, and a signature of the query made with the secret (see `Injection` in the engine). Each
// operation says which it needs, so the market data and a team's own account are served by one
// provider and the first of them still goes out with no key.
//
// Binance refuses requests from the United States on `api.binance.com`. The market data is also
// served at `data-api.binance.vision`, which does not, and is used for it. What needs an account
// cannot be had from a deployment in the United States.
//
// Checked: the market data against recorded responses (fixtures/, recorded with record.ts); the
// signature against the example Binance documents; and the rest only as far as what the client of
// Binance's own makes of each is read. No request that needs an account has been sent to Binance
// with a real key.
const PAGING: Readonly<Record<string, PaginationDefinition>> = {
  // Candles come oldest first. Without `startTime`, Binance gives the latest ones, so each page
  // walks backward with `endTime` one millisecond before the oldest open time (Binance includes
  // `endTime`). With `startTime`, Binance walks forward from it, so each page advances `startTime`
  // past the newest close time, stopping once past `endTime` if one was set.
  klines: {
    next: ({ input, response }) => {
      const list = response.body;
      if (!Array.isArray(list) || list.length === 0) return null;
      if (typeof input.query.startTime === "number") {
        const newestClose = at(list, list.length - 1, 6);
        if (typeof newestClose !== "number" || !Number.isInteger(newestClose))
          return null;
        const nextStart = newestClose + 1;
        if (
          typeof input.query.endTime === "number" &&
          nextStart > input.query.endTime
        )
          return null;
        return { query: { ...input.query, startTime: nextStart } };
      }
      const oldestOpen = at(list, 0, 0);
      if (
        typeof oldestOpen !== "number" ||
        !Number.isInteger(oldestOpen) ||
        oldestOpen <= 0
      )
        return null;
      return { query: { ...input.query, endTime: oldestOpen - 1 } };
    },
  },
};

export const binance: ProviderDefinition = {
  name: "binance",
  meta: {
    title: "Binance",
    topics: ["crypto"],
    kind: "data",
    logo,
    summary:
      "Prices, order books and candles from Binance with no key, and an account's trading, wallet and earn with a key.",
    homepage: "https://www.binance.com",
    documentation: "https://developers.binance.com/docs/binance-spot-api-docs",
    ask: [
      {
        say: "What is the price of Bitcoin on Binance right now?",
        operation: "price",
        sample: sampleOf(priceFixture),
        reply:
          "**BTCUSDT** on Binance spot is trading at **$73,934.01**.\n\nWant me to check the 24-hour change, order book depth, or recent daily candles?",
      },
      {
        say: "How did Ethereum move on Binance over the last day?",
        operation: "ticker-24h",
        sample: sampleOf(ticker24hFixture),
        reply:
          "**BTCUSDT** 24-hour summary on Binance:\n\n- **Last price**: $73,932.01 (-0.515%, -$382.89)\n- **Open**: $74,314.90\n- **Weighted avg**: $73,675.31",
      },
      {
        say: "Show me the daily candles for Bitcoin for the last week.",
        operation: "klines",
        sample: sampleOf(klinesFixture),
        reply:
          "Recent daily **BTCUSDT** candles on Binance:\n\n| Open | High | Low | Close | Volume (BTC) |\n|---|---|---|---|---|\n| $74,851.44 | $75,599.22 | $73,750.00 | $75,368.41 | 15,687.17 |\n| $75,368.41 | $75,442.01 | $72,727.27 | $73,796.06 | 16,466.18 |\n| $73,796.06 | $74,179.64 | $73,209.12 | $73,932.00 | 7,491.69 |",
      },
    ],
    limits: [
      "Market data needs no key. Everything about an account needs an API key and secret, and cannot be had from the United States.",
      "It does not withdraw, transfer between accounts, or make gift codes, and it does not change the protection of an account.",
      "Futures (USDⓈ-M and COIN-M), options and portfolio margin are served too, with the same key. Their market data needs no key, as the spot's does not.",
    ],
    keySource: {
      url: "https://www.binance.com/en/my/settings/api-management",
      steps: [
        "Create an API key and name it.",
        "Give it only the permissions that are needed, and leave withdrawals off.",
        "Restrict it to the address duang's calls come from.",
        "Copy the API key and the secret now: the secret is shown once.",
      ],
    },
  },
  hosts: [API, MARKET, ...OWN_ADDRESSES],
  headers: { Accept: "application/json" },
  auth: { fields: ["key", "secret"] },
  failure,
  operations: serving(generated.map(operationOf), SERVES).map(paged(PAGING)),
};
