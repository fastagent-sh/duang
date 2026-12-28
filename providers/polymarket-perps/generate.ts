// Writes the operations of providers/polymarket-perps from the OpenAPI document that Polymarket
// publishes for its perpetuals exchange.
//
//   bun providers/polymarket-perps/generate.ts && bunx biome check --write providers/polymarket-perps
//
// The document is at docs.polymarket.com/api-spec/perps-openapi.json. The engine reads it as it
// reads a team's (see packages/engine/src/openapi); what is written, in generated/info.ts, is that
// data. This needs no key and sends nothing but the read of the document.
//
// Only what Polymarket serves to anyone is offered: the `/v1/info` requests, which are market data
// and the public record of an account. What is left out, and why, is written in generated/skipped.ts:
// - the trading and account requests: orders, withdrawals and transfers move funds and are signed
//   with a wallet's proxy, and what reads an account needs credentials that a wallet's private key
//   makes and that expire after a week, which is not a credential a team connects;
// - the WebSocket API, which a call cannot carry.
import { mkdirSync, writeFileSync } from "node:fs";
import { importOpenApi, type Skipped } from "@duang-ai/engine/openapi";
import type { Written } from "./shared";

const SOURCE = "https://docs.polymarket.com/api-spec/perps-openapi.json";

/** What a person reads an operation's group as. */
const GROUPS: Readonly<Record<string, string>> = {
  ping: "Exchange",
  time: "Exchange",
  exchange: "Exchange",
  assets: "Exchange",
  fees: "Exchange",
  "limit-tiers": "Exchange",
  instruments: "Markets",
  tickers: "Markets",
  statistics: "Markets",
  "exchange-statistics": "Markets",
  bbo: "Markets",
  book: "Markets",
  index: "Markets",
  trades: "Markets",
  klines: "Markets",
  "mark-history": "Markets",
  "funding-history": "Markets",
  "public-portfolio": "Accounts",
  "public-fills": "Accounts",
  "public-position-fills": "Accounts",
  registered: "Accounts",
  builder: "Accounts",
  "check-invite-code": "Accounts",
  leaderboard: "Leaderboards and competitions",
  competitions: "Leaderboards and competitions",
  competition: "Leaderboards and competitions",
  "competition-leaderboard": "Leaderboards and competitions",
  "competition-account": "Leaderboards and competitions",
  "competition-widget": "Leaderboards and competitions",
};
const RENAMED: Readonly<Record<string, string>> = {
  "get-info-fees": "fees",
  "get-exchange-statistics": "exchange-statistics",
  "get-funding-history": "funding-history",
  "get-public-position-fills": "public-position-fills",
};

// Real values, so that what needs no key can be tried as it is written: the first instrument, a
// wallet, the live competition and an hour of the past.
const WALLET = "0x958bdb8aa30b8e5bd1fe4ee071f309c84e97f826";
const START = 1794400000000;
const VALUES: Readonly<Record<string, unknown>> = {
  instrument_id: 1,
  asset: "SP500",
  address: WALLET,
  start_timestamp: START,
  end_timestamp: START + 86_400_000,
  competition_id: 1,
  interval: "1h",
  code: "WELCOME",
};

type Schema = { enum?: unknown[]; type?: string; minimum?: number };

function exampleOf(
  input: Written["input"],
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const name of (input.required ?? []) as readonly string[]) {
    const schema = input.properties[name] as Schema;
    out[name] = (VALUES[name] ??
      schema.enum?.[0] ??
      (schema.type === "integer" || schema.type === "number"
        ? Math.max(1, schema.minimum ?? 1)
        : "x")) as string | number | boolean;
  }
  return out;
}

const response = await fetch(SOURCE);
if (!response.ok) throw new Error(`${SOURCE} answered ${response.status}`);
const imported = importOpenApi(await response.json());

const written: Written[] = [];
const skipped: { method: string; path: string; reason: string }[] = (
  imported.skipped as readonly Skipped[]
).map((left) => ({ ...left }));
for (const operation of imported.operations) {
  const left = (reason: string) =>
    skipped.push({ method: operation.method, path: operation.path, reason });
  if (!operation.path.startsWith("/v1/info")) {
    left(
      operation.path.startsWith("/v1/account") ||
        operation.path.startsWith("/v1/blp")
        ? "It reads or changes an account, which takes credentials that a wallet makes and that expire in a week"
        : "It trades, or moves funds, and is signed with a wallet's proxy",
    );
    continue;
  }
  if (operation.method !== "GET") {
    left(
      "It trades or reads a private account, and is signed with a wallet's proxy",
    );
    continue;
  }
  const name = RENAMED[operation.name] ?? operation.name.replace(/^get-/, "");
  const group = GROUPS[name];
  if (group === undefined) throw new Error(`${name} has no group`);
  written.push({
    ...operation,
    name,
    group,
    examples: [{ input: exampleOf(operation.input) }],
  } as Written);
}
skipped.push({
  method: "*",
  path: "wss://ws.perpetuals.polymarket.com/v1/ws",
  reason: "It is a WebSocket, which a call cannot carry",
});

const directory = new URL("./generated/", import.meta.url);
mkdirSync(directory, { recursive: true });
const HEADER =
  "// Generated by providers/polymarket-perps/generate.ts from the OpenAPI document Polymarket publishes. Do not edit.\n";
writeFileSync(
  new URL("info.ts", directory),
  `${HEADER}import type { Written } from "../shared";\n\nexport const info: readonly Written[] = ${JSON.stringify(written)};\n`,
);
writeFileSync(
  new URL("skipped.ts", directory),
  `${HEADER}\n/** What is not offered, and why. */\nexport const skipped = ${JSON.stringify(skipped)} as const;\n`,
);
console.log(`${written.length} operations, ${skipped.length} left out`);
