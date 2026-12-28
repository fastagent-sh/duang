import {
  at,
  type Input,
  type Json,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { bodyOf } from "../input";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import { serving } from "../serve";
import balanceFixture from "./fixtures/ethereum-get-balance.json" with {
  type: "json",
};
import pricesFixture from "./fixtures/token-prices-by-symbol.json" with {
  type: "json",
};
import walletTokensFixture from "./fixtures/tokens-by-wallet.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";
import { CHAINS, rpcOperations } from "./rpc";
import { SERVES } from "./serves";

// Alchemy is the blockchain infrastructure behind much of web3: a node for each of some seventy
// chains, and Data APIs that answer across chains what a wallet holds, did and costs. It is served
// with a team's own key, which goes in the `Authorization` header (Alchemy takes it there for every
// API, which keeps it out of the address), and what is asked is charged to the compute units of its
// plan.
//
// Two kinds of operation. The Data APIs (see generate.ts) are REST requests to `api.g.alchemy.com`
// that take the chains as a parameter: `tokens-by-wallet`, `nfts-by-wallet`, `transfers-by-wallet`
// and the prices of tokens now and over time. The nodes (see rpc.ts) are JSON-RPC, and each chain is
// an address of its own, so each method of each of six chains is an operation named for both
// (`ethereum-get-balance`, `base-get-logs`): the Ethereum methods that read, and Alchemy's own for
// tokens, allowances, transfers and receipts. The other chains that Alchemy serves are not here
// yet, and the Data APIs reach them all.
//
// Recorded with the key that Alchemy publishes for its documentation (`docs-demo`, which answers
// only a request that says it comes from the documentation's site): the price of a token and the
// latest block, and an unknown key's 401 (`Must be authenticated!`) for a node and for a Data API.
// What a call takes is in compute units (CU), and its answer does not say how many: Alchemy's page of
// compute unit costs gives each method's, the same on every chain (read 2026-11-17). A call is
// metered at that when the answer is a success, and a request to `transfers-by-wallet` is 480 for
// each network it names. Whether the Data APIs of one price also cost more for several networks,
// the page does not say, and they are metered at the one price.
//
// Not here: sending a transaction, the filters and subscriptions that a node keeps, the `debug_`
// and `trace_` methods, the NFT API (whose requests are for one chain each, as the nodes' are, and
// whose by-wallet request is `nfts-by-wallet`), the Smart Wallets and the webhooks.

/** The compute units of the node's methods, by operation name without the chain's. */
const NODE_CU: Readonly<Record<string, number>> = {
  "block-number": 10,
  "chain-id": 0,
  "gas-price": 20,
  "max-priority-fee-per-gas": 10,
  "fee-history": 10,
  "get-balance": 20,
  "get-transaction-count": 20,
  "get-code": 20,
  "get-storage-at": 20,
  call: 26,
  "estimate-gas": 20,
  "get-logs": 60,
  "get-block-by-number": 20,
  "get-block-by-hash": 20,
  "get-block-transaction-count": 20,
  "get-block-receipts": 20,
  "get-transaction": 20,
  "get-transaction-receipt": 20,
  "get-token-balances": 20,
  "get-token-metadata": 10,
  "get-token-allowance": 20,
  "get-asset-transfers": 120,
  "get-transaction-receipts": 250,
};

/** The compute units of the Data APIs, by operation name. */
const DATA_CU: Readonly<Record<string, number>> = {
  "tokens-by-wallet": 360,
  "token-balances-by-wallet": 200,
  "nft-collections-by-wallet": 600,
  "nfts-by-wallet": 1_000,
  "historical-token-prices": 40,
  "token-prices-by-symbol": 40,
  "token-prices-by-address": 40,
};

const succeeded = (status: number, body: Json | undefined): boolean =>
  status >= 200 && status < 300 && at(body, "error") === undefined;

/** The networks a request of the transfers API names, which are 480 compute units each. */
const networksOf = (input: Input): number => {
  const { networks } = bodyOf(input);
  return Array.isArray(networks) ? Math.max(1, networks.length) : 1;
};

const usageOf = (
  most: (input: Input) => number,
  units: (input: Input) => number = most,
): UsageDefinition => ({
  meters: {
    cu: {
      estimate: most,
      count: ({ input, response }) =>
        succeeded(response.status, response.body) ? units(input) : null,
    },
  },
});

/** The usage of an operation, or none when the page of costs does not name its method. */
function usageFor(name: string): UsageDefinition | undefined {
  if (name === "transfers-by-wallet")
    return usageOf((input) => 480 * networksOf(input));
  const data = DATA_CU[name];
  if (data !== undefined) return usageOf(() => data);
  const chain = CHAINS.find((entry) => name.startsWith(`${entry.name}-`));
  const units =
    chain === undefined
      ? undefined
      : NODE_CU[name.slice(chain.name.length + 1)];
  return units === undefined ? undefined : usageOf(() => units);
}

export const alchemy: ProviderDefinition = {
  name: "alchemy",
  meta: {
    title: "Alchemy",
    topics: ["crypto"],
    kind: "data",
    logo,
    summary:
      "Wallet tokens, NFTs, transfers and prices across chains, and the nodes of Ethereum, Base, Arbitrum, Optimism, Polygon and BNB.",
    homepage: "https://www.alchemy.com",
    documentation: "https://www.alchemy.com/docs",
    ask: [
      {
        say: "What is the current price of ETH and BTC in dollars?",
        operation: "token-prices-by-symbol",
        sample: sampleOf(pricesFixture),
        reply:
          "## Current token prices (USD)\n\n| Token | Price | Last updated |\n|---|---|---|\n| **ETH** | **$2,025.51** | 2026-11-12 11:48 UTC |\n| **BTC** | **$72,820.37** | 2026-11-12 11:48 UTC |\n\nWant me to check historical prices or look up token balances for a wallet?",
      },
      {
        say: "Which tokens does 0xd8dA...6045 hold on Ethereum mainnet, with their value?",
        operation: "tokens-by-wallet",
        sample: sampleOf(walletTokensFixture),
        reply:
          "## Ethereum token holdings: `0xd8dA…6045`\n\n| Token | Network | Balance | Price (USD) |\n|---|---|---|---|\n| **ETH** (native) | `eth-mainnet` | **5.799 ETH** | **$1,822.74** (~$10,570) |\n| **ANON** | `eth-mainnet` | 200,000 | — |\n| **HOLY** (Holy Trinity) | `eth-mainnet` | 0 | — |\n\nNative ETH accounts for the priced balance (~$10.57k at $1,822.74/ETH).\n\nWant me to include Base or Arbitrum balances, or inspect NFTs held by this wallet?",
      },
      {
        say: "What is the ETH balance of 0xd8dA...6045 on Ethereum mainnet?",
        operation: "ethereum-get-balance",
        sample: sampleOf(balanceFixture),
        reply:
          "## Ethereum mainnet balance\n\n| Field | Value |\n|---|---|\n| **Address** | `0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045` |\n| **Block tag** | `latest` |\n| **Raw balance (hex wei)** | `0x506a9d72ec36d56a` |\n| **ETH balance** | **5.7946 ETH** |\n\nWant me to look up ERC-20 token balances or recent asset transfers for this address?",
      },
    ],
    limits: [
      "Reads only: it cannot send a transaction or sign anything.",
      "Each request consumes compute units of the team's Alchemy plan.",
    ],
    keySource: {
      url: "https://dashboard.alchemy.com",
      steps: [
        "Sign in to the Alchemy dashboard and open Apps.",
        "Create an app (or open one) and copy its API key.",
      ],
    },
  },
  hosts: [
    "https://api.g.alchemy.com",
    ...CHAINS.map((chain) => `https://${chain.host}.g.alchemy.com`),
  ],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  operations: [
    ...serving(operationsOf(generated), SERVES),
    ...rpcOperations,
  ].map((operation) => {
    const usage = usageFor(operation.name);
    const read =
      operation.name === "tokens-by-wallet" ? { effect: "read" as const } : {};
    return usage === undefined
      ? { ...operation, ...read }
      : { ...operation, ...read, usage };
  }),
};
