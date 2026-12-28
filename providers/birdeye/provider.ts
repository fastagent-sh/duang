import {
  at,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import priceFixture from "./fixtures/defi-price.json" with { type: "json" };
import trendingFixture from "./fixtures/defi-token-trending.json" with {
  type: "json",
};
import holdersFixture from "./fixtures/defi-v3-token-holder.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";

// Birdeye Data is a source of on-chain market data for Solana and some twenty other chains: the
// price, the candles, the liquidity and the trades of tokens and pairs, their holders and their
// security, wallets' portfolios, profit and loss and identities, the tokens that are new, trending
// or meme, what smart money does, and the perpetuals of Hyperliquid. It is served with a team's
// own key, and every request consumes compute units of its plan.
//
// The operations are the documentation's endpoints (see generate.ts), read as a team's import of
// it is: each takes the endpoint's parameters under their own names, and a POST's input is `body`.
// The chain is the header `x-chain`, which is an input of each operation (Solana by default); an
// address of an EVM chain is its checksum address. A request that is not allowed to this account
// is 403 and that is not authenticated 401; the rate limit is 429 and the answers are
// `{ success, data }`, or `{ success: false, message }`. No success was recorded, as there is no
// key to record with: an unknown key's 401 is (`defi-price-invalid-key`). Not here: the account's
// own credit usage, and the WebSocket streams.
//
// A request consumes compute units (CU), and its answer does not say how many: Birdeye's page of
// compute unit costs gives each endpoint's. Those that cost one number whatever they ask are metered
// at it (`CU`, from the page, read 2026-11-17), when the answer is a success. The others have a
// cost that depends on what is asked, the candles of a chart, the tokens of a batch or the
// resolution and lookback of liquidity, and are not metered, so they are not sold.

/** The compute units of the endpoints that cost one number, by method and path. */
const CU: Readonly<Record<string, number>> = {
  "GET /blockchain/v1/account/detail": 5,
  "GET /blockchain/v1/account/token-accounts": 2,
  "GET /blockchain/v1/token/metadata": 5,
  "GET /blockchain/v1/transaction/detail": 10,
  "GET /defi/historical_price_unix": 5,
  "GET /defi/networks": 1,
  "GET /defi/price": 3,
  "GET /defi/price_volume/single": 7,
  "GET /defi/token_creation_info": 35,
  "GET /defi/token_overview": 18,
  "GET /defi/token_security": 30,
  "GET /defi/token_trending": 30,
  "GET /defi/tokenlist": 30,
  "GET /defi/txs/pair": 10,
  "GET /defi/txs/pair/seek_by_time": 12,
  "GET /defi/txs/token": 10,
  "GET /defi/txs/token/seek_by_time": 12,
  "GET /defi/v2/markets": 25,
  "GET /defi/v2/tokens/new_listing": 25,
  "GET /defi/v2/tokens/top_traders": 30,
  "GET /defi/v3/all-time/trades/single": 10,
  "GET /defi/v3/pair/overview/single": 18,
  "GET /defi/v3/price/stats/single": 8,
  "GET /defi/v3/search": 25,
  "GET /defi/v3/token/exit-liquidity": 15,
  "GET /defi/v3/token/fee/single": 5,
  "GET /defi/v3/token/holder": 30,
  "GET /defi/v3/token/list": 50,
  "GET /defi/v3/token/list/scroll": 300,
  "GET /defi/v3/token/market-data": 10,
  "GET /defi/v3/token/meme/detail/single": 15,
  "GET /defi/v3/token/meme/list": 30,
  "GET /defi/v3/token/meta-data/single": 3,
  "GET /defi/v3/token/mint-burn-txs": 15,
  "POST /defi/v3/token/money-flow": 10,
  "GET /defi/v3/token/trade-data/single": 12,
  "GET /defi/v3/token/txs": 12,
  "GET /defi/v3/txs": 12,
  "GET /defi/v3/txs/latest-block": 1,
  "GET /holder/v1/distribution": 30,
  "GET /identity/v1/domains": 5,
  "GET /identity/v1/single": 30,
  "GET /market/v1/blockchain-metrics": 40,
  "GET /perps/v1/token/liquidation_map": 20,
  "GET /perps/v1/token/list": 10,
  "GET /perps/v1/token/open_positions": 10,
  "GET /perps/v1/token/overview": 5,
  "GET /perps/v1/wallet/list": 10,
  "GET /perps/v1/wallet/open_positions": 5,
  "GET /perps/v1/wallet/overview": 5,
  "POST /perps/v1/wallet/trade_fills": 5,
  "POST /perps/v1/wallet/transfers": 5,
  "GET /smart-money/v1/token/list": 20,
  "GET /token/v1/chart/tag-holdings": 20,
  "GET /token/v1/first-buyers": 25,
  "GET /token/v1/holder-positions": 30,
  "GET /token/v1/holder-profile": 30,
  "GET /token/v1/holder/chart": 30,
  "POST /token/v1/transfer": 10,
  "POST /token/v1/transfer/total": 1,
  "GET /token/v1/wallet-tags-tracker": 30,
  "GET /token/v1/wallet-tags-tracker/details": 30,
  "GET /trader/gainers-losers": 30,
  "GET /trader/txs/seek_by_time": 12,
  "GET /utils/v1/credits": 1,
  "GET /v1/wallet/list_supported_chain": 1,
  "GET /v1/wallet/token_balance": 20,
  "GET /v1/wallet/token_list": 50,
  "GET /v1/wallet/tx_list": 50,
  "GET /wallet/v2/balance-change": 10,
  "GET /wallet/v2/current-net-worth": 30,
  "GET /wallet/v2/funded-by": 30,
  "GET /wallet/v2/leaderboard": 25,
  "GET /wallet/v2/net-worth": 50,
  "GET /wallet/v2/net-worth-details": 40,
  "GET /wallet/v2/pnl/chart": 30,
  "POST /wallet/v2/pnl/details": 30,
  "GET /wallet/v2/pnl/summary": 30,
  "POST /wallet/v2/transfer": 10,
  "POST /wallet/v2/transfer/total": 1,
};

const usageOf = (units: number): UsageDefinition => ({
  meters: {
    cu: {
      estimate: () => units,
      count: ({ response }) =>
        response.status >= 200 &&
        response.status < 300 &&
        at(response.body, "success") !== false
          ? units
          : null,
    },
  },
});

export const birdeye: ProviderDefinition = {
  name: "birdeye",
  meta: {
    title: "Birdeye",
    topics: ["crypto"],
    kind: "data",
    logo,
    summary:
      "On-chain token, pair and wallet data of Solana and 20 more chains: prices, candles, liquidity, trades, holders and PnL.",
    homepage: "https://birdeye.so",
    documentation: "https://data.birdeye.so/docs",
    ask: [
      {
        say: "Retrieve the latest Solana price for wrapped SOL (So111...1112).",
        operation: "defi-price",
        sample: sampleOf(priceFixture),
        reply:
          "## Token price: Wrapped SOL (`So1111…1112`)\n\n| Metric | Value |\n|---|---|\n| **Price (USD)** | **$71.77** (`71.7689`) |\n| **24h change** | **+0.63%** |\n| **Price in native SOL** | `1.0` |\n| **Last updated** | 2026-11-17 01:54:26 UTC |\n\nWant me to pull OHLCV candles or top holders for another Solana or EVM token?",
      },
      {
        say: "Show the top holders and concentration of USDC on Solana.",
        operation: "defi-v3-token-holder",
        sample: sampleOf(holdersFixture),
        reply:
          "## Top holders: Solana USDC (`EPjFWd…TDt1v`)\n\n- **Total holders:** 9,758,115 · **Top-10 share:** **44.89%**\n\n| Rank | Owner address | Balance (USDC) |\n|---|---|---|\n| **1** | `7VHUFJ…4BmE` | **1,699,073,509.78** |\n| **2** | `H8BgJg…5hss` | **1,453,554,372.91** |\n| **3** | `4Dg89g…3xvi` | **191,179,550.73** |\n\nWant me to inspect holder distribution for another token or check recent DEX liquidity?",
      },
      {
        say: "Which Solana tokens are trending right now?",
        operation: "defi-token-trending",
        sample: sampleOf(trendingFixture),
        reply:
          "## Trending Solana tokens (top 3)\n\n| Rank | Token | Price | 24h change | 24h volume | Liquidity |\n|---|---|---|---|---|---|\n| **1** | **Bonk** (`Bonk`) | $0.00000233 | -0.10% | $563.4k | $4.46M |\n| **2** | **GTA VI** (`GTA6`) | $0.01453 | **+112.47%** | **$8.72M** | $1.47M |\n| **3** | **Huma Finance** (`HUMA`) | $0.00952 | **+50.13%** | $281.6k | $636.7k |\n\n**GTA6** leads 24h volume and momentum (+112.5%), while **Bonk** holds the deepest liquidity ($4.46M).\n\nWant me to pull OHLCV candles or holder concentration for any of these?",
      },
    ],
    limits: [
      "Every request consumes compute units of the team's Birdeye plan, and a plan can not reach every endpoint.",
      "No WebSocket streams: each call is a request for the data as of now.",
    ],
    keySource: {
      url: "https://data.birdeye.so",
      steps: [
        "Sign in to Birdeye Data and open the Security section of the dashboard.",
        "Create an API key and copy it.",
      ],
    },
  },
  hosts: ["https://public-api.birdeye.so"],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "header", name: "X-API-KEY", value: "{key}" }] },
  operations: operationsOf(generated).map((operation) => {
    const units = CU[`${operation.request.method} ${operation.request.path}`];
    return units === undefined
      ? operation
      : { ...operation, usage: usageOf(units) };
  }),
};
