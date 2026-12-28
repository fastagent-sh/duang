import type {
  ProviderDefinition,
  UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import { numberedPages, paged, serving } from "../serve";
import marketsFixture from "./fixtures/coins-markets.json" with {
  type: "json",
};
import simplePriceFixture from "./fixtures/simple-price.json" with {
  type: "json",
};
import tokenContractFixture from "./fixtures/token-data-contract-address.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";
import { SERVES } from "./serves";

// CoinGecko is the largest independent source of crypto prices and market data: coins, exchanges,
// derivatives, NFTs, treasuries and, through GeckoTerminal, the pools, tokens and wallets of the
// DEXs of 200+ networks. It is served with a team's own key.
//
// The operations are CoinGecko's own OpenAPI document for its Pro API (see generate.ts), read as a
// team's import of it is: each operation takes the document's parameters under their own names.
// The Pro API is at `pro-api.coingecko.com` and takes the key as `x-cg-pro-api-key`; a Demo key,
// which CoinGecko issues for nothing, is not accepted there (error 10010 or 10011), and the Demo
// API is at another address with another header, so a team connects a Pro plan's key. No success
// was recorded, as there is no key to record with. An invalid or missing key is HTTP 401 with
// `status.error_code` 10002, which the engine reads as a refused credential by default; the rate
// limit is 429 and a parameter that is wrong is 400 with 10014.
//
// Every call takes one call credit, whatever it asks, as long as CoinGecko answers it (CoinGecko's
// plans are of call credits, and none of its pages names an endpoint that takes more). Its answers
// do not say what they took, so a call is metered at one credit when it answers with a success and
// at none otherwise: an error is not charged. That was not seen on an account, which the Demo key
// the recordings were made with cannot do.
//
// Not here: the account's own usage (`/key`), the WebSocket streams and the webhooks.

const USAGE: UsageDefinition = {
  meters: {
    credits: {
      estimate: () => 1,
      count: ({ response }) =>
        response.status >= 200 && response.status < 300 ? 1 : null,
    },
  },
};

// The markets are listed a page of `per_page` coins at a time, until a page has none.
const PAGING = {
  "coins-markets": numberedPages("page", { items: [] }),
  // A wallet's holdings, a page of `per_page` of them at a time, until a page has none.
  "wallet-token-balances": numberedPages("page", {
    items: ["data", "attributes", "balances"],
  }),
};

export const coingecko: ProviderDefinition = {
  name: "coingecko",
  meta: {
    title: "CoinGecko",
    topics: ["crypto"],
    kind: "data",
    logo,
    summary:
      "Crypto prices, market data, exchanges, NFTs and onchain DEX pools, tokens and wallets.",
    homepage: "https://www.coingecko.com",
    documentation: "https://docs.coingecko.com",
    ask: [
      {
        say: "Which coins have the biggest market cap, and how much did they move today?",
        operation: "coins-markets",
        sample: sampleOf(marketsFixture),
        reply:
          "## Top cryptocurrencies by market cap\n\n| Rank | Coin | Price (USD) | 24h change | Market cap | 24h volume |\n|---|---|---|---|---|---|\n| **1** | **Bitcoin** (`BTC`) | **$64,704** | +0.05% | **$1.30T** | $32.07B |\n| **2** | **Ethereum** (`ETH`) | **$1,825.27** | +0.38% | **$223.11B** | $11.75B |\n| **3** | **Tether** (`USDT`) | **$0.9992** | -0.01% | **$175.30B** | $49.70B |\n\nWant me to expand to the top 20 coins or pull 30-day OHLC history for Bitcoin or Ethereum?",
      },
      {
        say: "What are the prices of bitcoin and ethereum in dollars?",
        operation: "simple-price",
        sample: sampleOf(simplePriceFixture),
        reply:
          "## Spot prices (USD)\n\n| Asset | Price (USD) | 24h change |\n|---|---|---|\n| **Bitcoin** (`bitcoin`) | **$64,716.00** | **+0.05%** |\n| **Ethereum** (`ethereum`) | **$1,825.67** | **+0.38%** |\n\nBoth majors are slightly positive over the last 24 hours.\n\nWant me to check additional coins or quote prices in EUR or BTC?",
      },
      {
        say: "Look up on-chain DEX data for Wrapped Ether (WETH) on Ethereum.",
        operation: "token-data-contract-address",
        sample: sampleOf(tokenContractFixture),
        reply:
          "## On-chain token: Wrapped Ether (`WETH` · Ethereum)\n\n| Metric | Value |\n|---|---|\n| **Contract** | `0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2` |\n| **Price (USD)** | **$1,825.27** |\n| **24h DEX volume** | **$360.74M** |\n| **Total DEX reserve** | **$749.14M** |\n| **Market cap / FDV** | $3.85B / $3.78B (2.07M WETH supply) |\n\nWant me to inspect its top DEX liquidity pools or look up a contract on Solana or Base?",
      },
    ],
    limits: [
      "Prices come as of the request: the WebSocket streams and the webhooks are not here.",
      "A team's key is a Pro API key; a free Demo key is not accepted by the Pro API.",
    ],
    keySource: {
      url: "https://www.coingecko.com/en/developers/dashboard",
      steps: [
        "Sign in to CoinGecko with a Pro plan and open the Developer Dashboard.",
        "Add a new key and copy it.",
      ],
    },
  },
  hosts: ["https://pro-api.coingecko.com"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "x-cg-pro-api-key", value: "{key}" }],
  },
  operations: serving(operationsOf(generated), SERVES).map((operation) =>
    paged(PAGING)({ ...operation, usage: USAGE }),
  ),
};
