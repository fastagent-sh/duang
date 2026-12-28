// Writes the operations of providers/strale from the OpenAPI document that Strale publishes for
// its API.
//
//   bun providers/strale/generate.ts && bunx biome check --write providers/strale
//
// Strale runs hundreds of capabilities (a company register lookup, a VAT check, a page read) behind
// one call, `/v1/do`, which names the capability to run, and lists them under `/v1/capabilities`.
// Its document also lists each capability a second time under `/x402/v2/`, for an agent that pays
// each call from a crypto wallet, which the engine does not do, so those are left out. What is
// left out is written in generated/skipped.ts with the reason; what takes or gives a credential
// is found by generate-app.ts. Running a capability or a solution spends the team's wallet, so it
// is a write, and so is anything else that is not a GET.
import { generateApp } from "../generate-app";

const LEFT_OUT = [
  [
    /^\/x402\//,
    "It is paid from a crypto wallet per call (x402), which a team's connection is not",
  ],
  [
    /^\/v1\/(signup|auth\/|api-keys|jobs\/webhook-secret)/,
    "It signs up, recovers or makes an account, a key or a secret, which are credentials",
  ],
  [
    /^\/v1\/files\//,
    "It downloads a file, which is not a request and an answer",
  ],
  [
    /^\/v1\/public\/ops\//,
    "It is the platform's own test and operations telemetry, not data",
  ],
  [
    /^\/\.well-known\/|^\/health$/,
    "It is for discovery of the service, not data",
  ],
] as const;

/** A name for an operation that the document does not name. */
const NAMES: Readonly<Record<string, string>> = {
  "GET /v1/capabilities": "list-capabilities",
  "GET /v1/capabilities/{slug}": "get-capability",
  "GET /v1/capabilities/health": "get-capabilities-health",
  "GET /v1/solutions": "list-solutions",
  "GET /v1/solutions/{slug}": "get-solution",
  "POST /v1/solutions/{slug}/execute": "execute-solution",
  "POST /v1/do": "execute-capability",
  "POST /v1/do/batch": "execute-capability-batch",
  "POST /v1/suggest": "suggest-capability",
  "GET /v1/suggest/typeahead": "search-capabilities",
  "GET /v1/wallet/balance": "get-wallet-balance",
  "POST /v1/wallet/topup": "create-wallet-topup",
  "GET /v1/wallet/transactions": "list-wallet-transactions",
  "GET /v1/transactions": "list-transactions",
  "GET /v1/transactions/{id}": "get-transaction",
  "DELETE /v1/transactions/{id}": "redact-transaction",
  "GET /v1/transactions/{id}/dispute": "get-transaction-dispute",
  "POST /v1/transactions/{id}/dispute": "dispute-transaction",
  "GET /v1/transactions/{id}/verify": "verify-transaction",
  "GET /v1/verify/{transactionId}": "verify-transaction-by-id",
  "GET /v1/audit/{transactionId}": "get-transaction-audit",
  "POST /v1/transactions/{id}/audit-token": "reissue-audit-token",
  "POST /v1/web3-assurance": "assess-web3-counterparty",
  "GET /v1/web3-assurance/methodology": "get-web3-methodology",
  "GET /v1/web3-assurance/source-quality": "get-web3-source-quality",
  "GET /v1/web3-assurance/bridge-config-index": "get-web3-bridge-index",
  "GET /v1/web3-assurance/trust-index": "get-web3-trust-index",
  "GET /v1/platform/facts": "get-platform-facts",
  "GET /v1/demand-signals": "list-demand-signals",
  "GET /v1/demand-signals/categories": "list-demand-signal-categories",
};

await generateApp({
  provider: "strale",
  source: "Strale API OpenAPI Spec",
  url: "https://api.strale.io/openapi.json",
  prepare: (operation, at) => {
    const name = NAMES[`${at.method} ${at.path}`];
    if (name !== undefined) operation.operationId = name;
  },
  // Asking for a suggestion only reads.
  read: ["suggest-capability"],
  refuse: (found) => LEFT_OUT.find(([path]) => path.test(found.path))?.[1],
  group: (found) =>
    /capabilit|\/do|suggest/.test(found.path)
      ? "Capabilities"
      : /solutions/.test(found.path)
        ? "Solutions"
        : /wallet/.test(found.path)
          ? "Wallet"
          : /transactions|audit|verify/.test(found.path)
            ? "Transactions"
            : /web3/.test(found.path)
              ? "Web3 assurance"
              : "Platform",
});
