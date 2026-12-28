// Writes the operations of providers/binance from Binance's own client for each of its products.
//
//   node providers/binance/generate.ts && bunx biome check --write providers/binance
//
// Binance publishes an OpenAPI document for its spot API, but it was last changed in October 2024
// and lacks about a third of what is served today. What is current is `binance-connector-js`,
// whose client for each product is generated from Binance's own description of it: one function
// for each endpoint, with its path, method, parameters (which are required, their types and
// enumerations), what each is for, and whether the request is signed. This reads those, at the
// commit named below so that a run gives what the last run gave, and needs no key. It sends nothing
// to Binance.
//
// What is written, in generated/<product>.ts, is data: each operation as the engine's imported
// operations are (see packages/engine/src/openapi), with what only Binance's way of authenticating
// adds. `shared.ts` turns it into operations, and `provider.ts` is the provider.
//
// What is left out, and why, is printed, and written in generated/skipped.ts so that a reader of
// the repository can see it too:
// - an operation that moves assets out of an account, or between accounts, or makes money into a
//   code someone can hold: withdrawals, transfers, gift codes. They are not offered until a team
//   asks for them to be.
// - an operation that weakens an account's protection: the fast-withdraw switch and the IP
//   restriction of a sub-account's key.
// - an operation that only starts a stream, which needs a WebSocket that a call cannot carry.
// - an operation that has a parameter that is not a plain value, which this does not describe.
import { mkdirSync, writeFileSync } from "node:fs";

const REPOSITORY = "binance/binance-connector-js";
const COMMIT = "e185a015dc3eae6225e9525f6f928422ff794d0c";
const RAW = `https://raw.githubusercontent.com/${REPOSITORY}/${COMMIT}`;

/**
 * The products whose clients are sent to `https://api.binance.com`, with what a person calls
 * them. The futures, the options, the portfolio margin and Alpha have addresses of their own and
 * are in `OWN` below. `cms` has no REST API in the client.
 */
const PRODUCTS: Readonly<Record<string, string>> = {
  spot: "Spot",
  wallet: "Wallet",
  "margin-trading": "Margin",
  "sub-account": "Sub-accounts",
  convert: "Convert",
  "simple-earn": "Simple Earn",
  staking: "Staking",
  "crypto-loan": "Crypto loans",
  "vip-loan": "VIP loans",
  "dual-investment": "Dual Investment",
  algo: "Algo trading",
  "copy-trading": "Copy trading",
  mining: "Mining",
  c2c: "C2C",
  fiat: "Fiat",
  pay: "Pay",
  rebate: "Rebate",
  "gift-card": "Gift cards",
  stocks: "Stocks",
  "w3w-prediction": "Prediction",
  "derivatives-trading-portfolio-margin-pro": "Portfolio margin Pro",
};

/**
 * The products that have an address of their own, with what a person calls them, where they are
 * served and what their operations are named after (the paths of one product's operations are the
 * names of another's, such as `exchange-information`, so each carries the product in its name).
 */
const OWN: Readonly<
  Record<string, { label: string; base: string; prefix: string }>
> = {
  "derivatives-trading-usds-futures": {
    label: "USDⓈ-M Futures",
    base: "https://fapi.binance.com",
    prefix: "usds-futures",
  },
  "derivatives-trading-coin-futures": {
    label: "COIN-M Futures",
    base: "https://dapi.binance.com",
    prefix: "coin-futures",
  },
  "derivatives-trading-options": {
    label: "Options",
    base: "https://eapi.binance.com",
    prefix: "options",
  },
  "derivatives-trading-portfolio-margin": {
    label: "Portfolio margin",
    base: "https://papi.binance.com",
    prefix: "portfolio-margin",
  },
  alpha: {
    label: "Alpha",
    base: "https://www.binance.com",
    prefix: "alpha",
  },
};
const PRODUCT_LABELS: Readonly<Record<string, string>> = {
  ...PRODUCTS,
  ...Object.fromEntries(
    Object.entries(OWN).map(([product, one]) => [product, one.label]),
  ),
};

/** What is left out of a product, by the path and method of an operation, with the reason. */
const SKIPS: readonly { readonly when: RegExp; readonly reason: string }[] = [
  {
    when: /^(POST|PUT|DELETE) .*(withdraw|Withdraw)/,
    reason: "moves assets out of the account",
  },
  {
    when: /^(POST|PUT|DELETE) .*([tT]ransfer|universalTransfer|subToSub|subToMaster)/,
    reason: "moves assets between accounts",
  },
  {
    when: /^(POST|PUT|DELETE) .*\/(asset-collection|auto-collection|dust)\b/,
    reason: "moves assets between accounts, or converts them without a price",
  },
  {
    when: /^(POST|PUT|DELETE) .*\/giftcard\//,
    reason: "turns funds into a code that whoever holds it can spend",
  },
  {
    when: /^(POST|PUT|DELETE) .*(FastWithdrawSwitch|ipRestriction)/,
    reason: "weakens the protection of the account",
  },
  {
    when: /^(POST|PUT|DELETE) .*\/(positionMargin|margin)$/,
    reason: "moves funds into or out of a position's margin",
  },
  {
    when: /^(POST|PUT|DELETE) .*(userDataStream|listen-key|listenKey)/,
    reason: "starts a stream, which needs a WebSocket",
  },
];

/**
 * What the market-data address serves, by path. It is not all of `/api/v3`: the newer market
 * endpoints and the old-trades lookup answer 404 there, so those stay on the main address.
 */
const MARKET = new Set([
  "/api/v3/ping",
  "/api/v3/time",
  "/api/v3/exchangeInfo",
  "/api/v3/depth",
  "/api/v3/trades",
  "/api/v3/aggTrades",
  "/api/v3/avgPrice",
  "/api/v3/klines",
  "/api/v3/uiKlines",
  "/api/v3/ticker",
  "/api/v3/ticker/24hr",
  "/api/v3/ticker/price",
  "/api/v3/ticker/bookTicker",
  "/api/v3/ticker/tradingDay",
]);

/**
 * The operations that are read with a POST: by the name its function has, or the path of a test
 * order, which is checked and not placed.
 */
const READS = /^(get|query|check|list|test)/;

/** What the market endpoints are called, which are what the hand-written provider called them. */
const NAMED: Readonly<Record<string, string>> = {
  "GET /api/v3/ticker/price": "price",
  "GET /api/v3/ticker/bookTicker": "book-ticker",
  "GET /api/v3/ticker/24hr": "ticker-24h",
  "GET /api/v3/depth": "depth",
  "GET /api/v3/klines": "klines",
  "GET /api/v3/trades": "trades",
  "GET /api/v3/avgPrice": "average-price",
  "GET /api/v3/exchangeInfo": "symbol-info",
};

interface Param {
  readonly name: string;
  readonly required: boolean;
  readonly type: string;
  readonly describes?: string;
}

interface Found {
  readonly product: string;
  readonly module: string;
  readonly function: string;
  readonly method: string;
  readonly path: string;
  readonly params: readonly Param[];
  readonly places: ReadonlyMap<string, string>;
  readonly signed: boolean;
  readonly doc: string;
}

async function text(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.text();
}

// The tree of the commit, to find a product's modules: they are not all named alike.
const tree = JSON.parse(
  await text(
    `https://api.github.com/repos/${REPOSITORY}/git/trees/${COMMIT}?recursive=1`,
  ),
) as { tree: { path: string }[] };
const modulesOf = (product: string) =>
  tree.tree
    .map((entry) => entry.path)
    .filter(
      (path) =>
        path.startsWith(`clients/${product}/src/rest-api/modules/`) &&
        path.endsWith(".ts") &&
        !path.endsWith("/index.ts"),
    )
    .sort();

/** Splits at the commas that are not inside brackets, as a signature's parameters are. */
function split(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at < list.length; at++) {
    const char = list[at];
    if ("<({[".includes(char as string)) depth++;
    else if (">)}]".includes(char as string)) depth--;
    else if (char === "," && depth === 0) {
      parts.push(list.slice(from, at));
      from = at + 1;
    }
  }
  parts.push(list.slice(from));
  return parts.map((part) => part.trim()).filter((part) => part !== "");
}

/** The index of the bracket that closes the one at `open`. */
function closing(source: string, open: number): number {
  const pairs: Record<string, string> = { "(": ")", "{": "}" };
  const start = source[open] as string;
  let depth = 0;
  for (let at = open; at < source.length; at++) {
    if (source[at] === start) depth++;
    else if (source[at] === pairs[start]) {
      depth--;
      if (depth === 0) return at;
    }
  }
  throw new Error("An unclosed bracket");
}

function enumerations(source: string): Map<string, (string | number)[]> {
  const found = new Map<string, (string | number)[]>();
  for (const match of source.matchAll(/export enum (\w+) \{([^}]*)\}/g))
    found.set(
      match[1] as string,
      [...(match[2] as string).matchAll(/=\s*(?:'([^']*)'|(-?\d+))/g)].map(
        (value) => (value[1] ?? Number(value[2])) as string | number,
      ),
    );
  return found;
}

function parse(product: string, module: string, source: string): Found[] {
  const found: Found[] = [];
  // What the API class of the module sends signed: its function has `{ isSigned: true }`.
  const signed = new Set<string>();
  const publics = [...source.matchAll(/\n {4}public (?:async )?(\w+)\(/g)];
  publics.forEach((match, index) => {
    const end = publics[index + 1]?.index ?? source.length;
    if (source.slice(match.index, end).includes("isSigned: true"))
      signed.add(match[1] as string);
  });
  for (const match of source.matchAll(/\n {8}(\w+): async \(/g)) {
    const open = (match.index as number) + match[0].length - 1;
    const close = closing(source, open);
    const afterSignature = source.slice(close, close + 40);
    if (!/^\): Promise<RequestArgs> => \{/.test(afterSignature)) continue;
    const params = split(source.slice(open + 1, close)).map((one): Param => {
      const parsed = /^(\w+)(\?)?: ([\s\S]+)$/.exec(one);
      if (parsed === null) throw new Error(`A parameter: ${one}`);
      return {
        name: parsed[1] as string,
        required: parsed[2] === undefined,
        type: (parsed[3] as string).trim(),
      };
    });
    const body = source.slice(close);
    const request = /endpoint: '([^']+)',\s*method: '([A-Z]+)'/.exec(body);
    if (request === null) throw new Error(`No endpoint for ${match[1]}`);
    const upTo = body.slice(0, request.index);
    const places = new Map<string, string>();
    for (const place of upTo.matchAll(
      /localVar(Query|Header|Body|Form)Parameter\['([^']+)'\]/g,
    ))
      places.set(place[2] as string, (place[1] as string).toLowerCase());
    // The comment just before the function.
    const before = source.slice(0, match.index);
    const end = before.lastIndexOf("*/");
    const start = before.lastIndexOf("/**", end);
    const gap = before.slice(end + 2);
    const doc =
      end > start && /^\s*$/.test(gap) ? before.slice(start, end) : "";
    found.push({
      product,
      module,
      function: match[1] as string,
      method: request[2] as string,
      path: request[1] as string,
      params,
      places,
      signed: signed.has(match[1] as string),
      doc,
    });
  }
  return found;
}

// --- Words ------------------------------------------------------------------------------------

/** A comment with its stars taken off, as lines. */
function lines(doc: string): string[] {
  return doc
    .replace(/^\/\*\*/, "")
    .split("\n")
    .map((line) => line.replace(/^\s*\*\s?/, "").trimEnd());
}

function plain(markup: string): string {
  return markup
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]*)\*\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:[-*]\s+|Note:\s*)/, "");
}

function shorten(words: string, most: number): string {
  if (words.length <= most) return words;
  const cut = words.slice(0, most - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > most / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

interface Said {
  readonly summary: string;
  readonly description: string;
  readonly weight?: string;
  readonly security?: string;
  readonly describes: ReadonlyMap<string, string>;
}

function say(doc: string, fallback: string): Said {
  const describes = new Map<string, string>();
  const prose: string[] = [];
  let weight: string | undefined;
  let security: string | undefined;
  for (const line of lines(doc)) {
    const param = /^@param \{[^}]*\} \[?(\w+)\]?\s*(.*)$/.exec(line);
    if (param !== null) {
      const said = plain(param[2] as string);
      if (said !== "" && !/^Please see Enums/.test(said))
        describes.set(param[1] as string, said);
      continue;
    }
    if (line.startsWith("@")) continue;
    const meta =
      /^(Weight\(\w+\)|Security Type|Unfilled Order Count|Data Source)\s*:\s*(.*)$/.exec(
        line,
      );
    if (meta !== null) {
      if ((meta[1] as string).startsWith("Weight"))
        weight = `${meta[1]}: ${meta[2]}`;
      if (meta[1] === "Security Type") security = (meta[2] as string).trim();
      continue;
    }
    // A table of the enumerations is in the parameters' own words, and is long.
    if (line.includes("|") || /^-{3,}/.test(line)) continue;
    prose.push(line);
  }
  const paragraphs = prose
    .join("\n")
    .split(/\n\s*\n/)
    .map(plain)
    .filter(
      (paragraph) =>
        paragraph !== "" &&
        !/^Notes:?$/.test(paragraph) &&
        !/^\*{0,2}Data Source/.test(paragraph.replace(/^Notes:\s*/, "")),
    );
  const first = paragraphs[0] ?? fallback;
  const sentence = /^(.+?[.!?])(\s|$)/.exec(first)?.[1] ?? first;
  return {
    summary: shorten(sentence, 140),
    description: shorten(paragraphs.join("\n\n") || fallback, 1000),
    ...(weight === undefined ? {} : { weight }),
    ...(security === undefined ? {} : { security }),
    describes,
  };
}

// --- Operations -------------------------------------------------------------------------------

const kebab = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase();

interface Skip {
  readonly product: string;
  readonly method: string;
  readonly path: string;
  readonly reason: string;
}

const skipped: Skip[] = [];
const all: Found[] = [];
// What a name means is of its product: two products have an enumeration of the same name, such as
// `Type`, with other values.
const enumsOfProduct = new Map<string, Map<string, (string | number)[]>>();
for (const product of Object.keys(PRODUCT_LABELS)) {
  const modules = modulesOf(product);
  if (modules.length === 0) throw new Error(`No modules for ${product}`);
  for (const module of modules) {
    const source = await text(`${RAW}/${module}`);
    const enums = enumsOfProduct.get(product) ?? new Map();
    enumsOfProduct.set(product, enums);
    for (const [name, values] of enumerations(source)) enums.set(name, values);
    all.push(...parse(product, module, source));
  }
}

/** A JSON schema for a parameter, or why there is none. */
function schemaOf(
  type: string,
  describes: string | undefined,
  enums: ReadonlyMap<string, (string | number)[]>,
): Record<string, unknown> | string {
  const note =
    describes === undefined ? {} : { description: shorten(describes, 400) };
  if (type === "string") return { type: "string", ...note };
  if (type === "boolean") return { type: "boolean", ...note };
  // A price or an amount can be written in more digits than a number holds, and a number such as
  // 0.0000001 is written 1e-7, which Binance does not read; as text it is as it was meant.
  if (type === "number")
    return {
      anyOf: [
        { type: "number" },
        { type: "string", pattern: "^-?[0-9]+(\\.[0-9]+)?$" },
      ],
      ...note,
    };
  if (type === "number | bigint") return { type: "integer", ...note };
  const values = enums.get(type);
  if (values !== undefined && values.length > 0)
    return { enum: values, ...note };
  // Binance reads a list or a structure as JSON written out, so it is text here.
  if (/^Array<|^object$|^Record</.test(type))
    return {
      type: "string",
      description: shorten(`${describes ?? "A value"} (JSON, as text)`, 400),
    };
  return `its parameter type ${type} is not one that this describes`;
}

/**
 * An input that the operation takes: each parameter it requires, filled with a value of its kind.
 * The values are made up, and nothing here has been sent to Binance with them: an operation
 * that needs an account cannot be tried without one.
 */
function exampleOf(
  properties: Record<string, unknown>,
  required: readonly string[],
): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const name of required) {
    const schema = properties[name] as Record<string, unknown>;
    const values = schema.enum as unknown[] | undefined;
    if (values !== undefined) {
      input[name] = values[0];
      continue;
    }
    const type = schema.type ?? "number";
    if (/symbols$/i.test(name)) input[name] = '["BTCUSDT"]';
    else if (/symbol$/i.test(name)) input[name] = "BTCUSDT";
    else if (type === "string") {
      input[name] = /(asset|coin|token|currency)$/i.test(name)
        ? "BTC"
        : /email/i.test(name)
          ? "someone@example.com"
          : /id$/i.test(name)
            ? "1"
            : /\(JSON, as text\)/.test(String(schema.description))
              ? "[]"
              : "x";
    } else if (type === "boolean") input[name] = true;
    else if (/time$/i.test(name)) input[name] = 1700000000000;
    else if (/^(limit|size|rows)$/i.test(name)) input[name] = 10;
    else input[name] = 1;
  }
  return input;
}

interface Written {
  readonly name: string;
  readonly group: string;
  readonly method: string;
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
  readonly fields: Record<string, "query">;
  readonly examples: { readonly input: Record<string, unknown> }[];
  /** `none` needs nothing, `key` the API key, `signed` the key and a signature. */
  readonly security: "none" | "key" | "signed";
  /** The market-data address, for an operation that is served there too. */
  readonly market?: true;
  /** The address of a product that is served at one of its own, such as the futures'. */
  readonly base?: string;
}

const written: Written[] = [];
const taken = new Map<string, string>();
const routes = new Set<string>();
for (const found of all) {
  const own = OWN[found.product];
  const route = `${found.method} ${found.path}`;
  // The same path is served by more than one address, so a route is of an address.
  const place = `${own?.base ?? ""} ${route}`;
  const skip = SKIPS.find((one) => one.when.test(route));
  if (skip !== undefined) {
    skipped.push({
      product: found.product,
      method: found.method,
      path: found.path,
      reason: skip.reason,
    });
    continue;
  }
  if (routes.has(place)) continue;
  const said = say(found.doc, kebab(found.function).replaceAll("-", " "));
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  let why: string | undefined;
  for (const param of found.params) {
    const place = found.places.get(param.name);
    if (place !== "query") {
      why = `its parameter ${param.name} goes in the ${place ?? "request"}, not the query`;
      break;
    }
    const schema = schemaOf(
      param.type,
      said.describes.get(param.name),
      enumsOfProduct.get(found.product) ?? new Map(),
    );
    if (typeof schema === "string") {
      why = schema;
      break;
    }
    properties[param.name] = schema;
    if (param.required) required.push(param.name);
  }
  if (why !== undefined) {
    skipped.push({
      product: found.product,
      method: found.method,
      path: found.path,
      reason: why,
    });
    continue;
  }
  const security: Written["security"] = found.signed
    ? "signed"
    : said.security === undefined || said.security === "NONE"
      ? "none"
      : "key";
  const market =
    own === undefined &&
    security === "none" &&
    found.method === "GET" &&
    MARKET.has(found.path);
  let name =
    own === undefined
      ? (NAMED[route] ?? kebab(found.function))
      : `${own.prefix}-${kebab(found.function)}`;
  if (taken.has(name)) name = `${found.product}-${name}`;
  if (taken.has(name))
    throw new Error(
      `The name ${name} of ${route} is taken by ${taken.get(name)}`,
    );
  taken.set(name, route);
  routes.add(place);
  const write =
    found.method !== "GET" &&
    !(
      found.method === "POST" &&
      (READS.test(found.function) || found.path.endsWith("/test"))
    );
  written.push({
    name,
    group: PRODUCT_LABELS[found.product] as string,
    method: found.method,
    path: found.path,
    effect: write ? "write" : "read",
    summary: said.summary,
    description: said.description,
    ...(said.weight === undefined ? {} : { notes: [said.weight] }),
    input: {
      type: "object",
      properties,
      ...(required.length === 0 ? {} : { required }),
      additionalProperties: false,
    },
    fields: Object.fromEntries(
      Object.keys(properties).map((key) => [key, "query" as const]),
    ),
    examples: [{ input: exampleOf(properties, required) }],
    security,
    ...(market ? { market: true as const } : {}),
    ...(own === undefined ? {} : { base: own.base }),
  });
}

// --- Output -----------------------------------------------------------------------------------

const directory = new URL("./generated/", import.meta.url);
mkdirSync(directory, { recursive: true });
const HEADER = `// Generated by providers/binance/generate.ts from ${REPOSITORY} at ${COMMIT.slice(0, 8)}. Do not edit.\n`;
const identifier = (product: string) =>
  product.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
for (const product of Object.keys(PRODUCT_LABELS)) {
  const here = written.filter((one) => one.group === PRODUCT_LABELS[product]);
  writeFileSync(
    new URL(`${product}.ts`, directory),
    `${HEADER}import type { Written } from "../shared";\n\nexport const ${identifier(product)}: readonly Written[] = ${JSON.stringify(here)};\n`,
  );
}
writeFileSync(
  new URL("index.ts", directory),
  `${HEADER}import type { Written } from "../shared";\n${Object.keys(
    PRODUCT_LABELS,
  )
    .map((product) => `import { ${identifier(product)} } from "./${product}";`)
    .join(
      "\n",
    )}\n\nexport const generated: readonly Written[] = [\n${Object.keys(
    PRODUCT_LABELS,
  )
    .map((product) => `  ...${identifier(product)},`)
    .join("\n")}\n];\n`,
);
writeFileSync(
  new URL("skipped.ts", directory),
  `${HEADER}\n/** What is not offered, and why. */\nexport const skipped = ${JSON.stringify(skipped)} as const;\n`,
);

const count = (rows: readonly { security: string }[], kind: string) =>
  rows.filter((row) => row.security === kind).length;
console.log(
  `${written.length} operations (${count(written, "none")} public, ${count(written, "key")} with a key, ${count(written, "signed")} signed), ${skipped.length} left out`,
);
const reasons = new Map<string, number>();
for (const skip of skipped)
  reasons.set(skip.reason, (reasons.get(skip.reason) ?? 0) + 1);
for (const [reason, n] of reasons) console.log(`  ${n} ${reason}`);
