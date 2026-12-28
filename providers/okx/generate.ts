// Writes the operations of providers/okx from OKX's own documentation of its v5 REST API.
//
//   NODE_USE_ENV_PROXY=1 node providers/okx/generate.ts && bunx biome check --write providers/okx
//
// OKX publishes no OpenAPI document. What it publishes in machine-readable form is
// `okx/ai-builder-openapi-md`: an index of every endpoint and, for each, the page of its
// documentation, with the parameters in a table (name, type, whether required, what it is for), its
// rate limit and an example request. This reads those, at the commit named below so that a run
// gives what the last run gave, for the global site (www.okx.com). It needs no key and sends
// nothing to OKX.
//
// What is written, in generated/<module>.ts, is data: each operation with its input, and where the
// input goes (the query, the JSON body, or a list as the whole body). `shared.ts` turns it into
// operations and `provider.ts` is the provider.
//
// What the documentation says and this reads:
// - An endpoint that needs no key says its rate limit is by IP, and one that needs an account says
//   it is by user. That is what tells a public operation from a signed one.
// - A request body is an object, except where the example in the page shows a list.
// - OKX writes every number as a string, and the input says so.
//
// What is left out, and why, is printed, and written in generated/skipped.ts so that a reader of
// the repository can see it too:
// - an operation that moves assets out of an account or between accounts: withdrawals, transfers,
//   the withdrawal of a bot's income, the moving of positions between accounts.
// - an operation that makes, deletes or changes the credentials of a sub-account, or its
//   permission to transfer out, or makes a sub-account.
// - an operation that the provider has already, written by hand.
import { mkdirSync, writeFileSync } from "node:fs";

const REPOSITORY = "okx/ai-builder-openapi-md";
const COMMIT = "192f7112218965821733cdcdf9bfcbeca99a14d5";
const RAW = `https://raw.githubusercontent.com/${REPOSITORY}/${COMMIT}/skills/okx-v5-api`;
const SITE = "okex";

/** What a person reads a module of the API as. */
const MODULES: Readonly<Record<string, string>> = {
  account: "Account",
  affiliate: "Affiliate",
  asset: "Funding",
  copytrading: "Copy trading",
  finance: "Earn",
  fiat: "Fiat",
  market: "Market data",
  public: "Public data",
  rfq: "Block trading",
  rubik: "Trading statistics",
  sprd: "Spread trading",
  support: "Support",
  system: "System",
  trade: "Trading",
  tradingBot: "Trading bots",
  users: "Sub-accounts",
};
/** Where a module is big, the part of it that a path names. */
const PARTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  finance: {
    savings: "Savings",
    "staking-defi": "Staking",
    "flexible-loan": "Flexible loan",
    okusd: "OKUSD",
    sfp: "Dual currency",
    "stable-rewards": "Stable rewards",
    sbe: "Structured",
  },
  tradingBot: {
    grid: "Grid bots",
    dca: "DCA bots",
    recurring: "Recurring buy",
    signal: "Signal bots",
    public: "Bot data",
  },
};

/** What is left out, by the method and path of an operation, with the reason. */
const SKIPS: readonly { readonly when: RegExp; readonly reason: string }[] = [
  {
    when: /^POST \/asset\/(withdrawal|cancel-withdrawal)$/,
    reason: "moves assets out of the account",
  },
  {
    when: /^POST \/fiat\/(create-withdrawal|cancel-withdrawal)$/,
    reason: "moves money out of the account",
  },
  {
    when: /^POST \/asset\/(transfer|subaccount\/transfer)$/,
    reason: "moves assets between accounts",
  },
  {
    when: /^POST \/tradingBot\/grid\/withdraw-income$/,
    reason: "moves the income of a bot to the account",
  },
  {
    when: /^POST \/account\/move-positions$/,
    reason: "moves positions between accounts",
  },
  {
    when: /^POST \/users\/subaccount\/(apikey|delete-apikey|modify-apikey)$/,
    reason: "makes, deletes or resets the credentials of a sub-account",
  },
  {
    when: /^POST \/users\/subaccount\/(set-transfer-out|create-subaccount)$/,
    reason: "makes a sub-account or lets one transfer assets out",
  },
  {
    when: /^GET \/market\/books-sbe$/,
    reason:
      "answers in a binary format (SBE), which a call cannot carry: the order book is `order-book`",
  },
];

/**
 * The endpoints that say their limit is by IP and still need a key: found by asking OKX for each
 * that needs none, which answered 50103 (the key header is empty).
 */
const KEYED = new Set([
  "GET /public/economic-calendar",
  "GET /finance/stable-rewards/apy-history",
]);

// A lead trader's unique code, a spread, and a series of event contracts, as they are listed now.
const LEAD = "9F25A5FBE6CFF912";
const SPREAD = "BTC-USD-261225_BTC-USD-270625";

/**
 * The inputs that the page does not tell: what a call needs to be tried with where it is not
 * marked required, or where it takes a code that only a listing gives. Each is tried against OKX.
 */
const EXAMPLES: Readonly<Record<string, Record<string, unknown>>> = {
  "copytrading-public-copy-traders": { uniqueCode: LEAD },
  "copytrading-public-current-subpositions": { uniqueCode: LEAD },
  "copytrading-public-pnl": { uniqueCode: LEAD, lastDays: "1" },
  "copytrading-public-preference-currency": { uniqueCode: LEAD },
  "copytrading-public-stats": { uniqueCode: LEAD, lastDays: "1" },
  "copytrading-public-subpositions-history": { uniqueCode: LEAD },
  "copytrading-public-weekly-pnl": { uniqueCode: LEAD },
  "market-index-components": { index: "BTC-USD" },
  "market-index-tickers": { quoteCcy: "USD" },
  "market-sprd-candles": { sprdId: SPREAD },
  "market-sprd-history-candles": { sprdId: SPREAD },
  "market-sprd-ticker": { sprdId: SPREAD },
  "sprd-books": { sprdId: SPREAD },
  "public-convert-contract-coin": { instId: "BTC-USDT-SWAP", sz: "1" },
  "public-delivery-exercise-history": {
    instType: "FUTURES",
    instFamily: "BTC-USD",
  },
  "public-estimated-price": { instId: "BTC-USD-261225" },
  "public-event-contract-events": { seriesId: "SOL-ABOVE-DAILY" },
  "public-event-contract-markets": { seriesId: "SOL-ABOVE-DAILY" },
  "public-funding-rate-history": { instId: "BTC-USDT-SWAP" },
  "public-instrument-tick-bands": { instType: "OPTION" },
  "public-insurance-fund": { instType: "SWAP", instFamily: "BTC-USD" },
  "public-mark-price": { instType: "SWAP" },
  "public-market-data-history": {
    module: "1",
    instType: "SPOT",
    instIdList: "BTC-USDT",
    dateAggrType: "daily",
    begin: "1794096000000",
    end: "1794268800000",
  },
  "public-option-trades": { instFamily: "BTC-USD" },
  "public-position-tiers": {
    instType: "SWAP",
    tdMode: "cross",
    instFamily: "BTC-USD",
  },
  "public-premium-history": { instId: "BTC-USDT-SWAP" },
  "public-underlying": { instType: "SWAP" },
  "rubik-stat-contracts-long-short-account-ratio-contract": {
    instId: "BTC-USDT-SWAP",
  },
  "rubik-stat-contracts-long-short-account-ratio-contract-top-trader": {
    instId: "BTC-USDT-SWAP",
  },
  "rubik-stat-contracts-long-short-position-ratio-contract-top-trader": {
    instId: "BTC-USDT-SWAP",
  },
  "rubik-stat-contracts-open-interest-history": { instId: "BTC-USDT-SWAP" },
  "rubik-stat-taker-volume-contract": { instId: "BTC-USDT-SWAP" },
  "rubik-stat-option-open-interest-volume-strike": {
    ccy: "BTC",
    expTime: "20261225",
  },
  "trading-bot-grid-ai-param": { algoOrdType: "grid", instId: "BTC-USDT" },
  "trading-bot-grid-grid-quantity": {
    instId: "BTC-USDT",
    runType: "1",
    algoOrdType: "grid",
    maxPx: "90000",
    minPx: "60000",
  },
  "trading-bot-grid-min-investment": {
    instId: "BTC-USDT",
    algoOrdType: "grid",
    maxPx: "90000",
    minPx: "60000",
    gridNum: "10",
    runType: "1",
  },
};

/** The operations the provider has by hand, by route. */
const HANDWRITTEN: Readonly<Record<string, string>> = {
  "GET /market/ticker": "ticker",
  "GET /market/books": "order-book",
  "GET /market/candles": "candles",
  "GET /market/trades": "trades",
  "GET /public/instruments": "instruments",
  "GET /public/funding-rate": "funding-rate",
  "GET /public/open-interest": "open-interest",
};

/** Where a path has a GET and a POST, what each is called. */
const NAMED: Readonly<Record<string, string>> = {
  "GET /trade/order": "trade-get-order",
  "POST /trade/order": "trade-place-order",
  "GET /trade/order-algo": "trade-get-order-algo",
  "POST /trade/order-algo": "trade-place-order-algo",
  "GET /sprd/order": "sprd-get-order",
  "POST /sprd/order": "sprd-place-order",
  "GET /account/bills-history-archive": "account-bills-history-archive",
  "POST /account/bills-history-archive": "account-apply-bills-history-archive",
  "GET /account/mmp-config": "account-mmp-config",
  "POST /account/mmp-config": "account-set-mmp-config",
  "GET /asset/monthly-statement": "asset-monthly-statement",
  "POST /asset/monthly-statement": "asset-apply-monthly-statement",
  "GET /rfq/maker-instrument-settings": "rfq-maker-instrument-settings",
  "POST /rfq/maker-instrument-settings": "rfq-set-maker-instrument-settings",
  "GET /rfq/mmp-config": "rfq-mmp-config",
  "POST /rfq/mmp-config": "rfq-set-mmp-config",
};

/** The POSTs that only compute or quote, and change nothing. */
const READS =
  /^POST \/(account\/position-builder(-graph)?|trade\/order-precheck|asset\/convert\/estimate-quote|fiat\/buy-sell\/quote|finance\/flexible-loan\/max-loan|finance\/sfp\/dcd\/(quote|redeem-quote)|tradingBot\/grid\/(min-investment|compute-margin-balance))$/;

// --- Reading the documentation -----------------------------------------------------------------

interface Indexed {
  readonly method: string;
  readonly path: string;
  readonly name: string;
  readonly module: string;
  readonly sites: Record<
    string,
    { supported: boolean; doc?: { en?: string } } | undefined
  >;
}

async function text(path: string): Promise<string> {
  const response = await fetch(`${RAW}/${path}`);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.text();
}

const index = JSON.parse(await text("index.json")) as {
  endpoints: Indexed[];
};
const supported = index.endpoints.filter((one) => {
  const site = one.sites[SITE];
  return site?.supported === true && site.doc?.en !== undefined;
});
const pages = new Map<Indexed, string>();
for (let at = 0; at < supported.length; at += 12)
  await Promise.all(
    supported.slice(at, at + 12).map(async (one) => {
      pages.set(
        one,
        await text(`docs/${SITE}/en/${one.sites[SITE]?.doc?.en as string}`),
      );
    }),
  );

interface Row {
  readonly level: number;
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
  readonly description: string;
}

const plain = (cell: string) =>
  cell
    .replace(/<br\s*\/?>/gi, "; ")
    .replace(/<[^>]+>/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .replace(/(;\s*)+/g, "; ")
    .replace(/^[;\s]+|[;\s|]+$/g, "")
    .trim();

function clip(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
}

/** The rows of the table under a heading that begins as given, or undefined where there is none. */
function table(page: string, heading: RegExp): Row[] | undefined {
  const lines = page.split("\n");
  const start = lines.findIndex((line) => heading.test(line));
  if (start < 0) return undefined;
  const rows: Row[] = [];
  let seen = 0;
  for (const line of lines.slice(start + 1)) {
    if (/^#{2,5} /.test(line)) break;
    if (!line.trim().startsWith("|")) {
      if (seen > 0) break;
      continue;
    }
    seen++;
    if (seen <= 2) continue;
    const cells = line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|");
    if (cells.length < 3) continue;
    const marked = /^\s*((?:>\s*)*)(.*)$/.exec(cells[0] as string);
    const level = (marked?.[1]?.match(/>/g) ?? []).length;
    const name = (marked?.[2] ?? "").replace(/[`*\s]/g, "");
    rows.push({
      level,
      name,
      type: plain(cells[1] as string).toLowerCase(),
      required: /^(yes|true|是)$/i.test(plain(cells[2] as string)),
      description: plain(cells.slice(3).join("|")),
    });
  }
  return rows;
}

// --- Writing -----------------------------------------------------------------------------------

const kebab = (word: string) =>
  word
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase();

function schemaOf(row: Row, children: readonly Row[], query: boolean) {
  const note =
    children.length === 0
      ? ""
      : ` Each has ${children.map((child) => `\`${child.name}\`${child.required ? " (required)" : ""}`).join(", ")}.`;
  const description = clip(`${row.description}${note}`, 600);
  const kind = kindOf(row.type);
  const described = description === "" ? {} : { description };
  // A query is text: a list or a structure there is a string as OKX reads it.
  if (!query && kind === "array-objects")
    return { type: "array", items: { type: "object" }, ...described };
  if (!query && kind === "array-strings")
    return { type: "array", items: { type: "string" }, ...described };
  if (!query && kind === "object") return { type: "object", ...described };
  const type =
    kind === "boolean" || kind === "integer" || kind === "number"
      ? kind
      : "string";
  return { type, ...described };
}

type Kind =
  | "array-objects"
  | "array-strings"
  | "object"
  | "boolean"
  | "integer"
  | "number"
  | "string";

/** What a type that the page names is. Anything that is not one of these is text. */
function kindOf(given: string): Kind {
  if (/^array/.test(given))
    return /string/.test(given) ? "array-strings" : "array-objects";
  if (/^object/.test(given)) return "object";
  if (/^bool/.test(given)) return "boolean";
  if (/^int/.test(given)) return "integer";
  if (/^(number|float|double)/.test(given)) return "number";
  return "string";
}

type Place = "query" | "body" | "items";

interface Written {
  readonly name: string;
  readonly group: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly effect: "read" | "write";
  readonly summary: string;
  readonly description: string;
  readonly notes?: string[];
  readonly input: {
    readonly type: "object";
    readonly properties: Record<string, unknown>;
    readonly required?: string[];
    readonly additionalProperties: false;
  };
  /** Where the input goes. */
  readonly place: Place;
  readonly examples: { readonly input: Record<string, unknown> }[];
  readonly security: "none" | "signed";
}

/** Values to try an operation with, by the name of what it asks for: made up where it is a thing of an account. */
function sampleOf(name: string, kind: Kind): unknown {
  if (kind === "boolean") return true;
  if (kind === "integer" || kind === "number") return 1;
  if (kind === "object") return {};
  if (kind === "array-objects") return [{}];
  if (kind === "array-strings") return ["1"];
  const known: Record<string, string> = {
    instId: "BTC-USDT",
    instType: "SPOT",
    ccy: "BTC",
    baseCcy: "BTC",
    quoteCcy: "USDT",
    uly: "BTC-USD",
    instFamily: "BTC-USD",
    side: "buy",
    ordType: "limit",
    tdMode: "cash",
    sz: "1",
    px: "1",
    ordId: "1",
    algoId: "1",
    clOrdId: "a1",
    posSide: "net",
    mgnMode: "cross",
    lever: "1",
    bar: "1H",
    period: "1D",
    amt: "1",
    type: "1",
    state: "live",
  };
  return known[name] ?? "1";
}

const written: Written[] = [];
const skipped: { method: string; path: string; reason: string }[] = [];
const taken = new Map<string, string>();
const anomalies: string[] = [];

for (const one of supported) {
  const page = pages.get(one) as string;
  const path = one.path.replace(/^\/api\/v5/, "");
  const route = `${one.method} ${path}`;
  const left = (reason: string) =>
    skipped.push({ method: one.method, path, reason });
  const excluded = SKIPS.find((skip) => skip.when.test(route));
  if (excluded !== undefined) {
    left(excluded.reason);
    continue;
  }
  const twin = HANDWRITTEN[route];
  if (twin !== undefined) {
    left(`It is the handwritten operation ${twin}`);
    continue;
  }
  if (one.method !== "GET" && one.method !== "POST")
    throw new Error(`${route} has the method ${one.method}`);

  const rule = /^#{3,5} Rate limit rule[^:：\n]*[:：] ?(.*)$/im.exec(page)?.[1];
  const limit = /^#{3,5} Rate limit(?! rule)[^:：\n]*[:：] ?(.*)$/im.exec(
    page,
  )?.[1];
  const publicly =
    !KEYED.has(route) &&
    (/^IP/.test(rule ?? "") ||
      /^User ID\(Private\) or IP/.test(rule ?? "") ||
      path.startsWith("/system/"));

  // The first sentence is what it is, and the page's own opening is what it does.
  const opening = page
    .split("\n")
    .slice(page.split("\n").findIndex((line) => /^### /.test(line)) + 1);
  const lead: string[] = [];
  for (const line of opening) {
    if (/^(#{2,5} |> |<aside|```|\|)/.test(line.trim())) break;
    lead.push(line);
  }
  // What it is is the page's title, and what it does is the page's own opening.
  const title = plain(one.name.replace(/^(GET|POST)\s*\/\s*/i, ""));
  const said = plain(lead.join(" "));
  const summary = clip(title || said, 140);

  const rows = table(page, /^#{3,5} Request parameters\s*$/i) ?? ([] as Row[]);
  for (const row of rows)
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(row.name))
      anomalies.push(
        `${route}: the parameter name ${JSON.stringify(row.name)}`,
      );
  const top: Row[] = [];
  const kids = new Map<Row, Row[]>();
  for (const row of rows) {
    if (row.level === 0) top.push(row);
    else {
      const parent = top[top.length - 1];
      if (parent !== undefined)
        kids.set(parent, [...(kids.get(parent) ?? []), row]);
    }
  }

  const example = /> Request Example\s*```[a-z]*\n([\s\S]*?)```/i.exec(
    page,
  )?.[1];
  const array =
    one.method === "POST" && /\bbody\s*\n?\s*\[/.test(example ?? "");
  const place: Place =
    one.method === "GET" ? "query" : array ? "items" : "body";

  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const row of top) {
    properties[row.name] = schemaOf(
      row,
      kids.get(row) ?? [],
      place === "query",
    );
    if (row.required) required.push(row.name);
  }
  const input =
    place === "items"
      ? {
          type: "object" as const,
          properties: {
            items: {
              type: "array",
              items: {
                type: "object",
                properties,
                ...(required.length === 0 ? {} : { required }),
              },
              minItems: 1,
              description: "The list that is sent as the whole body.",
            },
          },
          required: ["items"],
          additionalProperties: false as const,
        }
      : {
          type: "object" as const,
          properties,
          ...(required.length === 0 ? {} : { required }),
          additionalProperties: false as const,
        };

  const forced = NAMED[route];
  const name =
    forced ?? kebab(path.slice(1).split("/").join("-").replace(/_/g, "-"));
  if (taken.has(name))
    throw new Error(
      `The name ${name} of ${route} is taken by ${taken.get(name)}`,
    );
  taken.set(name, route);

  const parts = PARTS[one.module];
  const part = parts?.[path.split("/")[2] ?? ""];
  const group = part ?? MODULES[one.module];
  if (group === undefined)
    throw new Error(`${route} is in the module ${one.module}`);

  const read =
    one.method === "GET" ||
    READS.test(route) ||
    (publicly && one.method === "POST");
  const sample: Record<string, unknown> = {};
  for (const row of top)
    if (row.required)
      sample[row.name] = sampleOf(
        row.name,
        place === "query" && /^(array|object)/.test(row.type)
          ? "string"
          : kindOf(row.type),
      );
  written.push({
    name,
    group,
    method: one.method,
    path: one.path,
    effect: read ? "read" : "write",
    summary,
    description: clip(said || title, 1000),
    ...(limit === undefined && rule === undefined
      ? {}
      : {
          notes: [
            `Rate limit: ${limit ?? "see OKX"}${rule === undefined ? "" : `, by ${rule}`}.`,
          ],
        }),
    input,
    place,
    examples: [
      {
        input:
          EXAMPLES[name] ?? (place === "items" ? { items: [sample] } : sample),
      },
    ],
    security: publicly ? "none" : "signed",
  });
}

if (anomalies.length > 0) {
  console.log(anomalies.join("\n"));
  throw new Error("Parameters that are not read");
}

// --- Output ------------------------------------------------------------------------------------

const directory = new URL("./generated/", import.meta.url);
mkdirSync(directory, { recursive: true });
const HEADER = `// Generated by providers/okx/generate.ts from ${REPOSITORY} at ${COMMIT.slice(0, 8)}. Do not edit.\n`;
const modules = [...new Set(supported.map((one) => one.module))].sort();
const file = (module: string) => kebab(module);
// `public` is not a name that a module can be given.
const identifier = (module: string) =>
  `${kebab(module).replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())}Operations`;
const moduleOf = (operation: Written) =>
  supported.find(
    (one) => one.path === operation.path && one.method === operation.method,
  )?.module as string;
for (const module of modules)
  writeFileSync(
    new URL(`${file(module)}.ts`, directory),
    `${HEADER}import type { Written } from "../shared";\n\nexport const ${identifier(module)}: readonly Written[] = ${JSON.stringify(
      written.filter((one) => moduleOf(one) === module),
    )};\n`,
  );
writeFileSync(
  new URL("index.ts", directory),
  `${HEADER}import type { Written } from "../shared";\n${modules
    .map(
      (module) => `import { ${identifier(module)} } from "./${file(module)}";`,
    )
    .join("\n")}\n\nexport const generated: readonly Written[] = [\n${modules
    .map((module) => `  ...${identifier(module)},`)
    .join("\n")}\n];\n`,
);
writeFileSync(
  new URL("skipped.ts", directory),
  `${HEADER}\n/** What is not offered, and why. */\nexport const skipped = ${JSON.stringify(skipped)} as const;\n`,
);

const count = (kind: string) =>
  written.filter((one) => one.security === kind).length;
console.log(
  `${written.length} operations (${count("none")} public, ${count("signed")} signed), ${skipped.length} left out`,
);
for (const skip of skipped)
  console.log(`  ${skip.method} ${skip.path}: ${skip.reason}`);
