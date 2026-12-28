import { at, type ProviderDefinition } from "@duang-ai/engine/definition";
import { operationsOf } from "../openapi";
import { emptyAt, pagesOf, type Serves, serving } from "../serve";
import { CRYPTO } from "./crypto";
import { generated } from "./generated";
import { logo } from "./logo";

// Surf (AskSurf) is a data platform for crypto and US equities: prices, candles and order books of
// exchanges, tokens, holders and transfers, wallets and their positions, decoded on-chain data
// that a SQL query reaches, Hyperliquid, stablecoins, real-world assets, prediction markets, funds
// and their portfolios, the wallets of smart money and what they trade, social and news signals,
// and the filings, statements and metrics of listed companies. It is served only by a team's own
// connection: there is no `usage` yet, so nothing of it is metered or sold. Surf takes credits from
// the team's own workspace for each call, and `me-credits` says what is left.
//
// The operations are Surf's own OpenAPI document (see generate.ts), read as a team's import of it
// is: each operation takes the document's parameters under their own names. Everything is a GET
// but the on-chain structured query, SQL query and SQL preflight, which only read, and the SQL job
// that is started with one write and stopped with another.
//
// Written from the document: nothing here has been checked against Surf with a key. A key that
// Surf does not know is HTTP 401, which the engine reads as a refused credential by default, and
// 429 is the rate limit. 402 is a workspace with no credits left and 403 a key without the
// permission group of the call, and neither is the connection's to mend, so both are the
// provider's rejection.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) =>
  response.status === 402 || response.status === 403
    ? "provider_rejected"
    : undefined;

// What a search and a page read are to a capability.
const SERVES: Record<string, Serves> = {
  "search-web": {
    capability: {
      name: "web.search",
      input: (asked) => ({ query: { q: asked.query, limit: asked.limit } }),
      output: ({ response }) => ({
        results: pagesOf(at(response.body, "data"), {
          url: "url",
          title: "title",
          snippet: ["description"],
        }),
      }),
    },
    noResult: emptyAt("data"),
  },
  "web-fetch": {
    capability: {
      name: "web.page.read",
      input: (asked) => ({ query: { url: asked.url } }),
      output: ({ response }) => ({
        content: at(response.body, "data", "content"),
      }),
    },
    noResult: emptyAt("data", "content"),
  },
};

export const surf: ProviderDefinition = {
  name: "surf",
  meta: {
    title: "Surf",
    topics: ["crypto", "stocks", "prediction-markets"],
    kind: "data",
    logo,
    summary:
      "Crypto and US equities data: prices, tokens, wallets, on-chain SQL, smart money, prediction markets, funds and filings.",
    homepage: "https://asksurf.ai",
    documentation: "https://docs.asksurf.ai",
    ask: [
      {
        say: "Which smart-money wallets bought this token this week, and how much?",
        operation: "smart-money-token-flows",
      },
      {
        say: "Run a SQL query on Ethereum for the biggest USDC transfers in the last 24 hours.",
        operation: "onchain-sql",
      },
      {
        say: "Show Apple's income statement and balance sheet for the last four quarters.",
        operation: "equity-income-statement",
      },
    ],
    limits: [
      "Surf takes credits from the team's own workspace for each call, and the cost differs by endpoint; `me-credits` is free and says the balance.",
      "A key has permission groups, and a call outside them is refused with 403; the rate limit depends on the plan.",
      "The on-chain SQL takes `SELECT` only, and a job that is started runs a paid query until it is cancelled.",
      "It is market and chain data, and does not trade, sign or move funds.",
    ],
    keySource: {
      url: "https://agents.asksurf.ai",
      steps: [
        "Sign in to Surf with Google or an email.",
        "Open the Dashboard and generate an API key; it begins with sk-.",
      ],
    },
  },
  hosts: ["https://api.asksurf.ai"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: serving(operationsOf(generated), { ...SERVES, ...CRYPTO }),
};
