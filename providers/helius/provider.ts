import {
  at,
  type ProviderDefinition,
  type UsageDefinition,
} from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { sampleOf } from "../sample";
import { numberedPages, paged, serving } from "../serve";
import assetsFixture from "./fixtures/get-assets-by-owner.json" with {
  type: "json",
};
import balancesFixture from "./fixtures/wallet-balances.json" with {
  type: "json",
};
import transfersFixture from "./fixtures/wallet-transfers.json" with {
  type: "json",
};
import { generated } from "./generated";
import { logo } from "./logo";
import { rpcOperations } from "./rpc";
import { SERVES } from "./serves";

// Helius is the Solana infrastructure that most of the chain's applications read it through: an RPC
// node for every standard method, the Digital Asset Standard (DAS) for NFTs, tokens and compressed
// assets, a wallet API that says what a wallet holds, did and is, and Parsed Events, which decode
// transactions with the programs' own IDLs. It is served with a team's own key, which goes in the
// query, and what is asked is charged to the credits of its plan.
//
// The Solana and DAS methods are JSON-RPC (see rpc.ts): each is an operation that is sent to the
// node as `{ jsonrpc, id, method, params }`, and an answer that has an `error` is a failure whatever
// its status says. The Wallet API and Parsed Events are REST (see generate.ts), read as a team's
// import of an OpenAPI document is. They are served from two addresses: the node
// (`mainnet.helius-rpc.com`) and `api.helius.xyz`, which is for the wallet requests.
//
// What a call takes is in credits, and its answer does not say how many: Helius' page of credit
// costs does (read 2026-11-17). A standard RPC call is 1, `getProgramAccounts` and every DAS method
// 10, Parsed Events 10 a request, and the Wallet API 100. They are metered at that when the answer
// is a success (an `error` in a JSON-RPC answer is not). Not metered, so not sold: a scan of Parsed
// Events, which adds a credit for each page of history it scans and does not say how many.
//
// Recorded with a key (fixtures/): an account, a balance, a blockhash, a token supply, the signatures
// of an address, an asset, a wallet's assets, the priority fee, and a wallet's balances, history and
// transfers. An unknown key's 401 is recorded too (the answer is the text `Unauthorized`). Not here:
// the methods that send a transaction or change the chain
// (`sendTransaction`, `requestAirdrop`), Helius Sender, the WebSocket and gRPC streams, the
// webhooks and the project's usage, which are the account's own, and the devnet.

const NODE = "https://mainnet.helius-rpc.com";
const API = "https://api.helius.xyz";

/** Credits by the operations that do not cost one: the DAS, the Parsed Events and the Wallet API. */
const CREDITS: Readonly<Record<string, number>> = {
  "get-program-accounts": 10,
  "get-asset": 10,
  "get-asset-batch": 10,
  "get-assets-by-owner": 10,
  "get-assets-by-group": 10,
  "get-assets-by-creator": 10,
  "get-assets-by-authority": 10,
  "search-assets": 10,
  "get-asset-proof": 10,
  "get-asset-proof-batch": 10,
  "get-signatures-for-asset": 10,
  "get-token-accounts": 10,
  "get-nft-editions": 10,
  "parsed-events-idl": 10,
  "parsed-events-idl-versions": 10,
  "parsed-events-transaction-history": 10,
  "parsed-events-transactions": 10,
  "wallet-balance-at": 100,
  "wallet-balances": 100,
  "wallet-funded-by": 100,
  "wallet-history": 100,
  "wallet-identity": 100,
  "wallet-transfers": 100,
};

/** Not metered: the scan of Parsed Events adds a credit for each page of history it reads. */
const NOT_METERED = new Set(["parsed-events-scan"]);

const usageOf = (credits: number): UsageDefinition => ({
  meters: {
    credits: {
      estimate: () => credits,
      count: ({ response }) =>
        response.status >= 200 &&
        response.status < 300 &&
        at(response.body, "error") === undefined
          ? credits
          : null,
    },
  },
});

const metered = <T extends { readonly name: string }>(operation: T): T =>
  NOT_METERED.has(operation.name)
    ? operation
    : { ...operation, usage: usageOf(CREDITS[operation.name] ?? 1) };

// The wallet's balances are a page of up to `limit` of them, until the answer says there are no more.
const PAGING = {
  "wallet-balances": numberedPages("page", {
    more: ["pagination", "hasMore"],
  }),
};

export const helius: ProviderDefinition = {
  name: "helius",
  meta: {
    title: "Helius",
    topics: ["crypto"],
    kind: "data",
    logo,
    summary:
      "Solana RPC, NFT and token assets (DAS), wallet balances and history, and decoded transactions.",
    homepage: "https://www.helius.dev",
    documentation: "https://www.helius.dev/docs",
    ask: [
      {
        say: "Which tokens does Solana wallet 83astB...Vcri hold, with their USD value?",
        operation: "wallet-balances",
        sample: sampleOf(balancesFixture),
        reply:
          "## Solana wallet balances: `83astB…Vcri`\n\n| Token | Mint | Balance | Price (USD) | Value (USD) |\n|---|---|---|---|---|\n| **SOL** (Solana) | `So1111…1111` | **0.001 SOL** | $71.77 | **$0.0718** |\n| **TACOCAT** | `89ANUn…UmVy` | **1** | — | — |\n\nTotal valued balance is **$0.0718** across 2 token accounts (`hasMore: false`).\n\nWant me to check recent transfers or full transaction history for this wallet?",
      },
      {
        say: "Which NFTs and DAS assets does Solana wallet 83astB...Vcri own?",
        operation: "get-assets-by-owner",
        sample: sampleOf(assetsFixture),
        reply:
          "## DAS assets owned by `83astB…Vcri`\n\n| Field | Value |\n|---|---|\n| **Owner** | `83astBRguLMdt2h5U1Tpdq5tjFoJ6noeGwaY3mDLVcri` |\n| **Last indexed slot** | `470,356,169` |\n| **Assets returned** | **0** (`total: 0`, page 1 of limit 3) |\n\nThis wallet currently holds no indexed NFTs or compressed DAS assets.\n\nWant me to inspect another Solana wallet or look up a specific asset by mint ID?",
      },
      {
        say: "Show the recent token transfers for Solana wallet 83astB...Vcri.",
        operation: "wallet-transfers",
        sample: sampleOf(transfersFixture),
        reply:
          "## Recent transfers: `83astB…Vcri`\n\n| Direction | Token | Amount | Counterparty | Signature |\n|---|---|---|---|---|\n| **In** | **SOL** | `0.001` | `7y1nkK…sDCM` | `5qyWG3…vL2` |\n| **In** | `89ANUn…UmVy` | `1` | `7y1nkK…sDCM` | `8hfmNm…9fk` |\n\nBoth transfers were incoming from `7y1nkK…sDCM` (no older pages available).\n\nWant me to decode a specific transaction signature or check priority fee estimates?",
      },
    ],
    limits: [
      "Reads only: it cannot send a transaction or sign anything.",
      "Each request consumes credits of the team's Helius plan; a wallet request costs a hundred.",
    ],
    keySource: {
      url: "https://dashboard.helius.dev",
      steps: [
        "Sign in to the Helius dashboard.",
        "Open API Keys and copy a key.",
      ],
    },
  },
  hosts: [NODE, API],
  headers: { Accept: "application/json" },
  auth: { inject: [{ in: "query", name: "api-key", value: "{key}" }] },
  operations: [
    ...rpcOperations,
    ...serving(operationsOf(generated), SERVES)
      .map((operation) =>
        operation.name.startsWith("wallet-")
          ? { ...operation, request: { ...operation.request, baseUrl: API } }
          : operation,
      )
      .map(paged(PAGING)),
  ].map(metered),
};
