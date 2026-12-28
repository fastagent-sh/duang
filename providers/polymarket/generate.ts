// Writes the operations of providers/polymarket from the OpenAPI documents Polymarket publishes.
//
//   bun providers/polymarket/generate.ts && bunx biome check --write providers/polymarket
//
// The CLOB's and Gamma's are at docs.polymarket.com/api-spec, and the Data API's is served by the
// Data API itself. They are read as they are now: the documents are not versioned, so what a run
// writes may differ from the last, and the difference is what changed at Polymarket. This needs no
// key and sends nothing but the three reads of the documents.
//
// The engine reads them as it reads a team's (see packages/engine/src/openapi); what is written,
// in generated/<api>.ts, is that data and how the CLOB authenticates each operation. `shared.ts`
// turns it into operations and `provider.ts` is the provider.
//
// What is left out, and why, is printed and written in generated/skipped.ts:
// - an operation that needs the wallet's signature (L1: creating or deriving API keys) or that
//   signs the order itself (placing orders). A wallet's private key is not a credential a team
//   connects, so these are not offered.
// - an operation that deletes or makes the credentials that duang itself is using.
// - an operation the provider's handwritten operations already are (they are bounded, and say what
//   a person asks with).
// - the Relayer, the Bridge and the combinatorial RFQ: each moves funds or needs a wallet's
//   signature, and is not part of what is here. The perpetuals API is the provider
//   polymarket-perps.
import { mkdirSync, writeFileSync } from "node:fs";
import { importOpenApi, type Skipped } from "@duang-ai/engine/openapi";
import { parse } from "yaml";
import type { Cursor, Written } from "./shared";

const SOURCES = [
  {
    api: "clob",
    url: "https://docs.polymarket.com/api-spec/clob-openapi.yaml",
    yaml: true,
  },
  {
    api: "gamma",
    url: "https://docs.polymarket.com/api-spec/gamma-openapi.yaml",
    yaml: true,
  },
  {
    api: "data",
    url: "https://data-api.polymarket.com/v2/openapi.json",
    yaml: false,
  },
] as const;

/** What a person reads an operation's group as, by the tag that Polymarket gives it. */
const GROUPS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  clob: {
    Trade: "Orders",
    "Market Data": "Prices and books",
    Data: "Prices and books",
    Markets: "Markets",
    Account: "Account",
    Notifications: "Account",
    Rewards: "Rewards",
    Rebates: "Rewards",
  },
  gamma: {
    "Gamma Status": "Service",
    Sports: "Sports",
    Tags: "Tags",
    Events: "Events",
    Markets: "Markets",
    Series: "Series",
    Comments: "Comments",
    Profiles: "Profiles",
    Search: "Search",
  },
  data: {
    feeds: "Activity",
    wallet: "Wallets",
    boards: "Leaderboards",
    markets: "Market state",
    service: "Service",
  },
};

/** Where each API puts the cursor of the next page in its answer, and takes it in a request. */
const CURSORS: Readonly<
  Record<string, { readonly field: string; readonly style: Cursor }>
> = {
  clob: { field: "next_cursor", style: "clob" },
  gamma: { field: "after_cursor", style: "keyset" },
  data: { field: "cursor", style: "data" },
};

/** Routes of the provider's handwritten operations, which a generated one would repeat. */
const HANDWRITTEN: Readonly<Record<string, string>> = {
  "gamma GET /public-search": "search",
  "gamma GET /markets": "markets",
  "gamma GET /markets/slug/{slug}": "market",
  "gamma GET /events": "events",
  "gamma GET /events/slug/{slug}": "event",
  "clob GET /book": "book",
  "clob GET /price": "price",
  "clob GET /midpoint": "midpoint",
  "clob GET /prices-history": "price-history",
};

const EXCLUDED: readonly { route: string; reason: string }[] = [
  {
    route: "clob POST /order",
    reason:
      "It places an order, which is signed with the wallet: a wallet's private key is not a credential a team connects",
  },
  {
    route: "clob POST /orders",
    reason:
      "It places orders, which are signed with the wallet: a wallet's private key is not a credential a team connects",
  },
  {
    route: "clob POST /auth/api-key",
    reason: "It is signed with the wallet (L1), which a team does not connect",
  },
  {
    route: "clob GET /auth/derive-api-key",
    reason: "It is signed with the wallet (L1), which a team does not connect",
  },
  {
    route: "clob GET /auth/api-keys",
    reason: "It is signed with the wallet (L1), which a team does not connect",
  },
  {
    route: "clob DELETE /auth/api-key",
    reason: "It deletes the API key that the calls are made with",
  },
  {
    route: "clob POST /auth/builder-api-key",
    reason: "It makes credentials, which a team makes at Polymarket",
  },
  {
    route: "clob DELETE /auth/builder-api-key",
    reason: "It revokes a builder's credentials",
  },
  ...["midpoints", "books", "prices", "last-trades-prices"].map((path) => ({
    route: `clob GET /${path}`,
    reason: `Polymarket refuses this as its document says it is asked (it answers every form of the query with \`Invalid payload\`); the POST of /${path} is offered`,
  })),
];

// A POST that only reads says so by its name.
const READS = /^get-|^post-orders-scoring$/;
// What an event carries is all its markets: the biggest are over 1 MB each, and an answer is at
// most 8 MiB. So a list of events is asked for with a `limit`, and a small one.
const EVENT_LISTS = new Set([
  "list-events-keyset",
  "list-events-pagination",
  "list-sport-events-results",
]);

// --- Example values -----------------------------------------------------------------------------

// Real ones, so that the operations that need no key can be tried as they are written: an outcome
// of a market that stays listed, its market, and the wallet at the top of the leaderboard.
const TOKEN =
  "42865728742506860386768556888821101266630139112044622335353850919229585308601";
const CONDITION =
  "0x723822eb2b143cee54c0bd7c1efba322b21f0051984c266df8879c394f1011c0";
const WALLET = "0x958bdb8aa30b8e5bd1fe4ee071f309c84e97f826";
const HASH = `0x${"1".repeat(64)}`;
// An event, a market, a tag, a series, a team and a comment that are listed, and who wrote it.
const EVENT = 35090;
const MARKET = 3215007;
const COMMENTER = "0x7d158db68481722b3502b2deaa0c9ca7b966d743";

/**
 * The inputs that are not told by the schema: Polymarket's documents do not mark a parameter that
 * a call needs one of, or that a path takes as an id, so what a call is tried with is said here.
 */
const EXAMPLES: Readonly<Record<string, Record<string, unknown>>> = {
  "get-team": { id: 216158 },
  "get-event": { id: EVENT },
  "get-event-tweet-count": { id: EVENT },
  "get-event-comments-count": { id: EVENT },
  "get-event-tags": { id: EVENT },
  "get-event-creator": { id: 1 },
  "get-market": { id: MARKET },
  "get-market-description": { id: MARKET },
  "get-market-tags": { id: MARKET },
  "get-tag": { id: 1512 },
  "get-tag-by-slug": { slug: "caitlin-clark" },
  "get-related-tags-by-id": { id: 1512 },
  "get-related-tags-by-slug": { slug: "caitlin-clark" },
  "get-tags-related-to-a-tag-by-id": { id: 1512 },
  "get-tags-related-to-a-tag-by-slug": { slug: "caitlin-clark" },
  "get-series": { id: 1 },
  "get-series-comments-count": { id: 1 },
  "get-series-summary-by-id": { id: 1 },
  "get-series-summary-by-slug": { slug: "nfl" },
  "get-comments-by-id": { id: 2089700 },
  "get-comments-by-user-address": { user_address: COMMENTER },
  "list-comments": { parent_entity_type: "Event", parent_entity_id: EVENT },
  "get-public-profile": { address: WALLET },
  "get-public-profile-by-user-address": { user_address: WALLET },
  "get-fee-rate": { token_id: TOKEN },
  "get-tick-size": { token_id: TOKEN },
  "get-neg-risk": { token_id: TOKEN },
  "get-markets-live-activity": { body: [CONDITION] },
  "get-batch-prices-history": { body: { markets: [TOKEN], interval: "1d" } },
  "get-activity": { user: WALLET },
  "get-combos": { user: WALLET },
  "get-approvals": { user: WALLET },
  "get-holders": { condition: CONDITION },
  "get-live-volume": { event_id: String(EVENT) },
  "get-positions": { user: WALLET },
  "get-combo-positions": { user: WALLET },
  "get-prices-history": { token_id: TOKEN, interval: "1d" },
  "get-resolutions": { condition: CONDITION },
  "get-tokens": { token_id: TOKEN },
  "data-get-trades": { user: WALLET },
  "get-user-pnl-v2": { user: WALLET },
  "get-user-stats": { user: WALLET },
  "get-user-volume": { user: WALLET },
  "get-value": { user: WALLET },
};

interface Schema {
  readonly type?: string;
  readonly enum?: readonly unknown[];
  readonly items?: Schema;
  readonly properties?: Record<string, Schema>;
  readonly required?: readonly string[];
  readonly $ref?: string;
  readonly pattern?: string;
  readonly oneOf?: readonly Schema[];
  readonly anyOf?: readonly Schema[];
  readonly minimum?: number;
  readonly [key: string]: unknown;
}

function sampleValue(
  name: string,
  schema: Schema,
  defs: Record<string, Schema>,
): unknown {
  if (schema.$ref !== undefined) {
    const target = defs[schema.$ref.replace("#/$defs/", "")];
    if (target === undefined) throw new Error(`No ${schema.$ref}`);
    return sampleValue(name, target, defs);
  }
  if (schema.enum !== undefined) return schema.enum[0];
  const variant = schema.oneOf?.[0] ?? schema.anyOf?.[0];
  if (variant !== undefined) return sampleValue(name, variant, defs);
  if (schema.type === "array")
    return [sampleValue(name, schema.items ?? { type: "string" }, defs)];
  if (schema.type === "object" || schema.properties !== undefined) {
    const out: Record<string, unknown> = {};
    for (const key of schema.required ?? [])
      out[key] = sampleValue(key, schema.properties?.[key] ?? {}, defs);
    return out;
  }
  if (schema.type === "boolean") return true;
  if (schema.type === "integer" || schema.type === "number")
    return Math.max(1, schema.minimum ?? 1);
  if (schema.pattern?.includes("{40}")) return WALLET;
  if (schema.pattern?.includes("{64}"))
    return /order|builder/i.test(name) ? HASH : CONDITION;
  if (schema.pattern === "^\\d+$") return "1";
  if (/token|asset_id|clob_token/i.test(name)) return TOKEN;
  if (/condition|^market/i.test(name)) return CONDITION;
  if (/^(user|address|maker_address|user_address)$/i.test(name)) return WALLET;
  if (/order_?id|^id$/i.test(name)) return name === "id" ? "1" : HASH;
  if (/date/i.test(name)) return "2026-11-01";
  if (/^q$/i.test(name)) return "bitcoin";
  if (/slug/i.test(name)) return "politics";
  return "x";
}

function exampleOf(input: Written["input"]): Record<string, unknown> {
  const defs = ((input as { $defs?: Record<string, Schema> }).$defs ??
    {}) as Record<string, Schema>;
  const out: Record<string, unknown> = {};
  for (const name of (input.required ?? []) as readonly string[])
    out[name] = sampleValue(name, input.properties[name] as Schema, defs);
  return out;
}

// --- Reading -----------------------------------------------------------------------------------

const written: Written[] = [];
const skipped: { api: string; method: string; path: string; reason: string }[] =
  [];
const taken = new Map<string, string>();

for (const source of SOURCES) {
  const response = await fetch(source.url);
  if (!response.ok)
    throw new Error(`${source.url} answered ${response.status}`);
  const text = await response.text();
  const document = (source.yaml ? parse(text) : JSON.parse(text)) as {
    paths: Record<
      string,
      Record<
        string,
        { tags?: string[]; security?: Record<string, unknown>[] | undefined }
      >
    >;
  };
  // A POST that only reads is told by its name, which is known after a first reading.
  const first = importOpenApi(document);
  const read = first.operations
    .filter((one) => one.method === "POST" && READS.test(one.name))
    .map((one) => one.name);
  const imported = importOpenApi(document, { read });
  for (const left of imported.skipped as readonly Skipped[])
    skipped.push({ api: source.api, ...left });

  for (const operation of imported.operations) {
    const route = `${source.api} ${operation.method} ${operation.path}`;
    const left = (reason: string) =>
      skipped.push({
        api: source.api,
        method: operation.method,
        path: operation.path,
        reason,
      });
    const excluded = EXCLUDED.find((one) => one.route === route);
    if (excluded !== undefined) {
      left(excluded.reason);
      continue;
    }
    const twin = HANDWRITTEN[route];
    if (twin !== undefined) {
      left(`It is the handwritten operation ${twin}`);
      continue;
    }
    const raw =
      document.paths[operation.path]?.[operation.method.toLowerCase()];
    // `security: []` and no `security` are both what needs nothing; an operation that is signed
    // with a key says so.
    const security = (raw?.security ?? []).length === 0 ? "none" : "l2";
    const tag = raw?.tags?.[0] ?? "";
    const group = GROUPS[source.api]?.[tag];
    if (group === undefined)
      throw new Error(`${route} has the tag ${JSON.stringify(tag)}`);

    // The Data API and the CLOB both have `get-trades` and `get-prices-history`.
    let name = operation.name;
    if (taken.has(name)) name = `${source.api}-${name}`;
    if (taken.has(name))
      throw new Error(
        `The name ${name} of ${route} is taken by ${taken.get(name)}`,
      );
    taken.set(name, route);

    const cursor = CURSORS[source.api];
    const paginated =
      cursor !== undefined &&
      operation.input.properties[cursor.field] !== undefined;
    const eventList = EVENT_LISTS.has(operation.name);
    const input = eventList
      ? {
          ...operation.input,
          properties: {
            ...operation.input.properties,
            limit: {
              ...(operation.input.properties.limit as object),
              maximum: 5,
            },
          },
          required: [
            ...new Set([
              ...((operation.input.required ?? []) as string[]),
              "limit",
            ]),
          ],
        }
      : operation.input;
    written.push({
      ...operation,
      name,
      input,
      api: source.api,
      group,
      security,
      ...(paginated ? { cursor: cursor.style } : {}),
      ...(eventList
        ? {
            notes: [
              "An event carries all its markets, and the biggest are over 1 MB each: `limit` is required, and at most 5.",
            ],
          }
        : {}),
      examples: [
        {
          input: (EXAMPLES[name] ??
            exampleOf(input)) as Written["examples"][0]["input"],
        },
      ],
    });
  }
}

for (const api of ["relayer", "bridge", "combos-rfq"])
  skipped.push({
    api,
    method: "*",
    path: "*",
    reason: "It moves funds, or needs a wallet's signature: it is not offered",
  });

// --- Output ------------------------------------------------------------------------------------

const directory = new URL("./generated/", import.meta.url);
mkdirSync(directory, { recursive: true });
const HEADER =
  "// Generated by providers/polymarket/generate.ts from the OpenAPI documents Polymarket publishes. Do not edit.\n";
for (const { api } of SOURCES)
  writeFileSync(
    new URL(`${api}.ts`, directory),
    `${HEADER}import type { Written } from "../shared";\n\nexport const ${api}: readonly Written[] = ${JSON.stringify(
      written.filter((one) => one.api === api),
    )};\n`,
  );
writeFileSync(
  new URL("index.ts", directory),
  `${HEADER}import type { Written } from "../shared";\nimport { clob } from "./clob";\nimport { data } from "./data";\nimport { gamma } from "./gamma";\n\nexport const generated: readonly Written[] = [...gamma, ...clob, ...data];\n`,
);
writeFileSync(
  new URL("skipped.ts", directory),
  `${HEADER}\n/** What is not offered, and why. */\nexport const skipped = ${JSON.stringify(skipped)} as const;\n`,
);

const count = (kind: string) =>
  written.filter((one) => one.security === kind).length;
console.log(
  `${written.length} operations (${count("none")} with no key, ${count("l2")} signed), ${skipped.length} left out`,
);
const reasons = new Map<string, number>();
for (const skip of skipped)
  reasons.set(skip.reason, (reasons.get(skip.reason) ?? 0) + 1);
for (const [reason, n] of reasons) console.log(`  ${n} ${reason}`);
