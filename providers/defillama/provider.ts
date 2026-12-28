import {
  at,
  type NoResultRule,
  type OperationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { parameters } from "../input";
import { sampleOf } from "../sample";
import chainsFixture from "./fixtures/chains.json" with { type: "json" };
import tvlFixture from "./fixtures/protocol-tvl.json" with { type: "json" };
import tokenPricesFixture from "./fixtures/token-prices.json" with {
  type: "json",
};
import { free } from "./generated/free";
import { pro } from "./generated/pro";
import { logo } from "./logo";
import { operationOf } from "./shared";

// DefiLlama publishes the value locked in DeFi, by chain and by protocol, the stablecoins, token
// prices, yields, and the volumes, fees and open interest of what is traded, with no key; and, with
// a key of its own Pro plan, the rest: token unlocks, hacks, raises, bridges, ETFs, oracles, forks,
// real-world assets, and the financial statements of US-listed companies. Four of its addresses are
// used for the free API, and `pro-api.llama.fi` for the Pro. The free operations are `anonymous`
// and free; the Pro's take the team's key, which goes before the path (`/<key>/api/...`).
//
// Seven of the free requests are written by hand below, to bound what they return and to say what a
// person asks with; the rest are written by generate.ts from the documents that DefiLlama publishes
// for agents (see it for what is left out).
//
// Checked against recorded responses (fixtures/, recorded with record.ts): the free requests that
// are written by hand. A protocol it does not know is a 400 with the text `Protocol not found`, and
// a token it has no price for is left out of `coins`, which comes back empty under a 200: those are
// the misses. The generated free requests were each sent once, outside the repository, and read;
// the Pro's are written from its document and have not been sent with a key.
//
// Not here: the list of every protocol (`/protocols`, about 9 MB) and the yield pools (`/pools`,
// about 11 MB), which are larger than duang returns (8 MiB) and so is the full history of a large
// protocol or stablecoin (`protocol`, `stablecoin`, which fail for those). `protocol-tvl` answers
// for a protocol whose slug is known, which is its name in lower case with dashes, such as `aave`
// or `lido`. The Pro key's `usage` request puts the key at the end of the path, where the rest put
// it at the start, and is not here.
const API = "https://api.llama.fi";
const COINS = "https://coins.llama.fi";
const STABLECOINS = "https://stablecoins.llama.fi";
const YIELDS = "https://yields.llama.fi";
const PRO = "https://pro-api.llama.fi";

const meta = (summary: string, description: string, notes?: string[]) => ({
  summary,
  description,
  ...(notes === undefined ? {} : { notes }),
});

const COIN = "[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+";
// Tokens are named `<chain>:<address>` for a contract, or `coingecko:<id>` for what CoinGecko lists.
const coins = {
  type: "string",
  pattern: `^${COIN}(,${COIN}){0,99}$`,
} as const;
const coinsNote =
  "`coins` are tokens joined by commas, each `<chain>:<address>` for a contract (`ethereum:0xdAC17F958D2ee523a2206206994597C13D831ec7`) or `coingecko:<id>` for a coin CoinGecko lists (`coingecko:bitcoin`).";

/** What the coin prices answer when none of the tokens asked for is known: an empty `coins`. */
const noCoins: NoResultRule = {
  when: ({ response }) => {
    const found = at(response.body, "coins");
    return (
      response.status === 200 &&
      typeof found === "object" &&
      found !== null &&
      !Array.isArray(found) &&
      Object.keys(found).length === 0
    );
  },
};

const chains: OperationDefinition = {
  name: "chains",
  meta: meta(
    "Every blockchain DefiLlama tracks, with the value locked in DeFi on it.",
    "Returns a list of chains, each with its `name`, its `tvl` (total value locked, in US dollars), its `tokenSymbol` and its `chainId` where it has one. The names are the ones `chain-tvl-history` takes. The list is about 400 chains long and is not sorted.",
  ),
  examples: [{ input: {} }],
  effect: "read",
  anonymous: true,
  input: { type: "object", properties: {}, additionalProperties: false },
  output: {
    type: "array",
    items: {
      type: "object",
      properties: { name: { type: "string" }, tvl: { type: "number" } },
      required: ["name"],
    },
  },
  request: { baseUrl: API, method: "GET", path: "/v2/chains" },
};

const chainTvlHistory: OperationDefinition = {
  name: "chain-tvl-history",
  meta: meta(
    "The value locked in DeFi on a chain, one point a day since it began.",
    "Returns a list of `{ date, tvl }`, with `date` in Unix seconds and `tvl` in US dollars, oldest first. `chain` is a name from `chains`, such as `Ethereum` or `Solana`; it is case-sensitive.",
    [
      "A chain that has been tracked for years has thousands of points, so the answer is long.",
    ],
  ),
  examples: [{ input: { path: { chain: "Ethereum" } } }],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: { chain: { type: "string", minLength: 1, maxLength: 64 } },
  }),
  output: {
    type: "array",
    items: {
      type: "object",
      properties: { date: { type: "integer" }, tvl: { type: "number" } },
      required: ["date", "tvl"],
    },
  },
  request: {
    baseUrl: API,
    method: "GET",
    path: "/v2/historicalChainTvl/{chain}",
  },
};

const protocolTvl: OperationDefinition = {
  name: "protocol-tvl",
  meta: meta(
    "The value locked in one DeFi protocol now, in US dollars.",
    "Returns one number: the protocol's total value locked, in US dollars. `protocol` is its slug, which is its name in lower case with dashes, such as `aave`, `uniswap-v3` or `lido`. A slug that DefiLlama does not know is not an error: the call ends with no result.",
  ),
  examples: [
    { input: { path: { protocol: "aave" } } },
    { input: { path: { protocol: "lido" } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: {
      protocol: { type: "string", pattern: "^[a-z0-9][a-z0-9._-]{0,99}$" },
    },
  }),
  noResult: {
    when: ({ response }) =>
      response.status === 400 && response.body === "Protocol not found",
  },
  output: { type: "number" },
  request: {
    baseUrl: API,
    method: "GET",
    path: "/tvl/{protocol}",
  },
};

const stablecoins: OperationDefinition = {
  name: "stablecoins",
  meta: meta(
    "The stablecoins DefiLlama tracks, with their circulating supply and price.",
    "Returns `peggedAssets`: each stablecoin with its `name`, `symbol`, `pegType` (such as `peggedUSD`), `pegMechanism`, `circulating` (by peg type), `price` and `chainCirculating` (its supply on each chain). Set `includePrices=true` for the prices.",
    [
      "The answer is about 600 KB, with every stablecoin and its supply on every chain.",
    ],
  ),
  examples: [{ input: { query: { includePrices: true } } }],
  effect: "read",
  anonymous: true,
  input: parameters({ query: { includePrices: { type: "boolean" } } }),
  output: {
    type: "object",
    properties: {
      peggedAssets: {
        type: "array",
        items: {
          type: "object",
          properties: { name: { type: "string" }, symbol: { type: "string" } },
          required: ["name"],
        },
      },
    },
    required: ["peggedAssets"],
  },
  request: {
    baseUrl: STABLECOINS,
    method: "GET",
    path: "/stablecoins",
  },
};

const pricesOutput = {
  type: "object",
  properties: { coins: { type: "object" } },
  required: ["coins"],
} as const;

const tokenPrices: OperationDefinition = {
  name: "token-prices",
  meta: meta(
    "The price now of tokens, by chain and address or by CoinGecko id.",
    `Returns \`coins\`, keyed by the token as it was asked for, each with its \`price\` in US dollars, \`symbol\`, \`timestamp\` (Unix seconds), \`confidence\` (0 to 1) and, for a contract, \`decimals\`. A token with no price is left out. ${coinsNote} If none has a price the call ends with no result.`,
  ),
  examples: [
    { input: { path: { coins: "coingecko:ethereum,coingecko:bitcoin" } } },
    {
      input: {
        path: { coins: "ethereum:0xdAC17F958D2ee523a2206206994597C13D831ec7" },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({ path: { coins: coins } }),
  noResult: noCoins,
  output: pricesOutput,
  request: {
    baseUrl: COINS,
    method: "GET",
    path: "/prices/current/{coins}",
  },
};

const tokenPriceHistory: OperationDefinition = {
  name: "token-price-history",
  meta: meta(
    "The price of tokens at one moment in the past.",
    `Returns \`coins\` as \`token-prices\` does, for the moment \`timestamp\` (Unix seconds), each with the \`price\` nearest to it and the \`timestamp\` that price is of. ${coinsNote}`,
  ),
  examples: [
    { input: { path: { timestamp: 1700000000, coins: "coingecko:ethereum" } } },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: { timestamp: { type: "integer", minimum: 1 }, coins: coins },
  }),
  noResult: noCoins,
  output: pricesOutput,
  request: {
    baseUrl: COINS,
    method: "GET",
    path: "/prices/historical/{timestamp}/{coins}",
  },
};

const tokenPriceChart: OperationDefinition = {
  name: "token-price-chart",
  meta: meta(
    "The price of tokens at regular steps over a stretch of time.",
    `Returns \`coins\`, each with its \`symbol\` and \`prices\`, a list of \`{ timestamp, price }\`. \`span\` is how many points, \`period\` is the step between them (a number and a unit: \`1h\`, \`4h\`, \`1d\`, \`1w\`), and \`start\` or \`end\` (Unix seconds) says where the stretch is; with neither it ends now. ${coinsNote}`,
  ),
  examples: [
    {
      input: {
        path: { coins: "coingecko:ethereum" },
        query: { span: 5, period: "1d" },
      },
    },
  ],
  effect: "read",
  anonymous: true,
  input: parameters({
    path: { coins: coins },
    query: {
      span: { type: "integer", minimum: 1, maximum: 500 },
      period: { type: "string", pattern: "^[0-9]{1,3}[mhdw]$" },
      start: { type: "integer", minimum: 1 },
      end: { type: "integer", minimum: 1 },
    },
  }),
  noResult: noCoins,
  output: pricesOutput,
  request: {
    baseUrl: COINS,
    method: "GET",
    path: "/chart/{coins}",
  },
};

/** An operation under the name of what it is about, as the generated ones are. */
const grouped = (group: string, operation: OperationDefinition) => ({
  ...operation,
  meta: { ...operation.meta, group },
});

export const defillama: ProviderDefinition = {
  name: "defillama",
  meta: {
    title: "DefiLlama",
    topics: ["crypto"],
    kind: "data",
    logo,
    summary:
      "DeFi value locked, stablecoins, prices and volumes with no key, and, with a Pro key, unlocks, hacks, bridges and ETFs.",
    homepage: "https://defillama.com",
    documentation: "https://api-docs.defillama.com",
    ask: [
      {
        say: "How much value is locked in Aave?",
        operation: "protocol-tvl",
        sample: sampleOf(tvlFixture),
        reply:
          "Aave's current total value locked (TVL) across all chains is **$16.21 billion** (`$16,205,648,545.66`).\n\nWant me to break this down by chain or compare it with other lending protocols?",
      },
      {
        say: "Which blockchains hold the most value in DeFi?",
        operation: "chains",
        sample: sampleOf(chainsFixture),
        reply:
          "Chains from the response:\n\n- **Mantle** (`MNT`): $104.79M TVL\n- **Moonbeam** (`GLMR`): $0 TVL\n- **Corn** (`CORN`): $0 TVL",
      },
      {
        say: "What are ETH and USDT worth now?",
        operation: "token-prices",
        sample: sampleOf(tokenPricesFixture),
        reply:
          "Current token prices from DefiLlama:\n\n- **ETH**: **$2,053.28** (confidence `0.999`)\n- **USDT**: **$0.9988** (confidence `0.999`)\n\nLet me know if you want historical prices or liquidity data.",
      },
    ],
    limits: [
      "It cannot list every protocol or the yield pools, and not the full history of a large protocol or stablecoin, because those answers are larger than duang returns.",
      "A protocol is asked for by its slug, which is not looked up from its name.",
      "The Pro operations need a Pro plan ($300 a month) key; the free ones need none.",
    ],
    keySource: {
      url: "https://defillama.com/subscription",
      steps: [
        "Subscribe to the DefiLlama API plan.",
        "Copy the API key from your account's API page.",
      ],
    },
  },
  hosts: [API, COINS, STABLECOINS, YIELDS, PRO],
  headers: { Accept: "application/json" },
  // The Pro key is a segment before the path: `https://pro-api.llama.fi/<key>/api/...`.
  auth: { inject: [{ in: "path", value: "/{key}" }] },
  operations: [
    grouped("TVL", chains),
    grouped("TVL", chainTvlHistory),
    grouped("TVL", protocolTvl),
    grouped("Stablecoins", stablecoins),
    grouped("Coins & Prices", tokenPrices),
    grouped("Coins & Prices", tokenPriceHistory),
    grouped("Coins & Prices", tokenPriceChart),
    ...free.map((one) => operationOf(one, false)),
    ...pro.map((one) => operationOf(one, true)),
  ],
};
