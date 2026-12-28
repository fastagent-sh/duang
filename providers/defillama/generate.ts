// Writes the operations of providers/defillama that are not written by hand, from the two
// documents that DefiLlama publishes for AI agents.
//
//   node providers/defillama/generate.ts && bunx biome check --write providers/defillama
//
// `llms-free.txt` lists the free API's requests and `llms-pro.txt` the Pro API's, each as a heading
// (`### GET /path`), the address it is served at, what it does, its parameters (name, where it
// goes, type, whether it is required, what it is for and an example) and what it returns. This
// reads those and sends nothing to DefiLlama: the documents are fetched, and what is written, in
// generated/free.ts and generated/pro.ts, is data, which `shared.ts` turns into operations.
//
// What is left out, and why, is printed and written in generated/skipped.ts:
// - the requests that provider.ts has by hand;
// - `/protocols` and `/pools`, whose answers are over 8 MiB whatever is asked, which is the most
//   that duang returns;
// - the Pro API's `/usage/{key}`, which puts the key at the end of the path, where a key that goes
//   at the start (as it does for every other request) cannot be.
// The Pro API also lists the free requests again with a higher rate limit; they are not repeated.
import { mkdirSync, writeFileSync } from "node:fs";

const FREE = "https://api-docs.defillama.com/llms-free.txt";
const PRO = "https://api-docs.defillama.com/llms-pro.txt";

/** The free requests that are written by hand in provider.ts. */
const BY_HAND = new Set([
  "/v2/chains",
  "/v2/historicalChainTvl/{chain}",
  "/tvl/{protocol}",
  "/stablecoins",
  "/prices/current/{coins}",
  "/prices/historical/{timestamp}/{coins}",
  "/chart/{coins}",
]);
const TOO_LARGE = new Set(["/protocols", "/pools"]);

/** Where the free API serves what, which the document says is all `api.llama.fi`; it is not. */
function freeBase(path: string): string {
  if (
    /^\/(prices|batchHistorical|percentage|block)\b/.test(path) ||
    path === "/chart/{coins}"
  )
    return "https://coins.llama.fi";
  if (path.startsWith("/stablecoin")) return "https://stablecoins.llama.fi";
  if (path === "/pools" || path === "/chart/{pool}")
    return "https://yields.llama.fi";
  return "https://api.llama.fi";
}

interface Param {
  readonly name: string;
  readonly in: "path" | "query";
  readonly type: "string" | "integer" | "number" | "boolean";
  readonly required: boolean;
  readonly describes?: string;
  readonly example?: string;
}

interface Found {
  readonly method: string;
  readonly path: string;
  readonly group: string;
  readonly describes: string;
  readonly returns?: string;
  readonly params: readonly Param[];
}

async function text(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.text();
}

function plain(markup: string): string {
  return markup
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]*)\*\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function shorten(words: string, most: number): string {
  if (words.length <= most) return words;
  const cut = words.slice(0, most - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > most / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function parse(source: string): Found[] {
  const found: Found[] = [];
  const lines = source.split("\n");
  let group = "";
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at] as string;
    const heading = /^## (.+)$/.exec(line);
    if (heading !== null) group = (heading[1] as string).trim();
    const head = /^#{3,4} (GET|POST|PUT|DELETE) (\/\S*)$/.exec(line);
    if (head === null) continue;
    const describes: string[] = [];
    const params: Param[] = [];
    let returns: string | undefined;
    let reading: "description" | "parameters" = "description";
    for (at++; at < lines.length; at++) {
      const next = lines[at] as string;
      if (/^#{2,4} /.test(next) || next === "---") {
        at--;
        break;
      }
      if (next.startsWith("**Base URL:**")) continue;
      if (next.startsWith("**Parameters:**")) {
        reading = "parameters";
        continue;
      }
      if (next.startsWith("Returns:")) {
        returns = plain(next.slice("Returns:".length));
        continue;
      }
      const param =
        /^ {2}- `(\w+)` \((path|query), (string|integer|number|boolean), (required|optional)\)(?: [—-] (.*))?$/.exec(
          next,
        );
      if (param !== null) {
        const said = param[5] ?? "";
        const example = /Example: `([^`]*)`/.exec(said)?.[1];
        const describe = plain(said.replace(/Example: `[^`]*`/, ""));
        params.push({
          name: param[1] as string,
          in: param[2] as Param["in"],
          type: param[3] as Param["type"],
          required: param[4] === "required",
          ...(describe === "" ? {} : { describes: describe }),
          ...(example === undefined ? {} : { example }),
        });
        continue;
      }
      if (reading === "description" && next.trim() !== "")
        describes.push(plain(next));
    }
    // A request that the document does not say a path part of is asked for it all the same.
    for (const [, name] of (head[2] as string).matchAll(/\{(\w+)\}/g))
      if (!params.some((param) => param.name === name))
        params.push({
          name: name as string,
          in: "path",
          type: "string",
          required: true,
        });
    found.push({
      method: head[1] as string,
      path: head[2] as string,
      group,
      describes: describes.join(" "),
      ...(returns === undefined ? {} : { returns }),
      params,
    });
  }
  return found;
}

/** Names that the words of the path do not make well, or that two requests would share. */
const RENAMED: Readonly<Record<string, string>> = {
  "/chart/{pool}": "pool-chart",
  "/v2/historicalChainTvl": "chain-tvl-history-all",
};

/** Examples that the document's own do not give well: one that is not text on one line, or one whose answer is over 8 MiB. */
const EXAMPLES: Readonly<Record<string, Record<string, string | number>>> = {
  "/batchHistorical": {
    coins: '{"coingecko:ethereum":[1666876743,1666862343]}',
  },
  "/protocol/{protocol}": { protocol: "uniswap-v3" },
  "/stablecoin/{asset}": { asset: 20 },
};

const kebab = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase();

/** The name of a request, from the words of its path: not the version, `api`, or what is filled in. */
function nameOf(path: string): string {
  const words = path
    .split("/")
    .filter((part) => part !== "" && !part.startsWith("{"))
    .filter((part) => part !== "api" && !/^v\d+$/.test(part))
    .map(kebab);
  return words.filter((word, i) => word !== words[i - 1]).join("-");
}

/** The value of an example, as its type. */
function exampleOf(param: Param): string | number | boolean {
  const example = param.example;
  if (example === undefined) {
    if (param.type === "boolean") return true;
    if (param.type === "integer" || param.type === "number") return 1;
    return "x";
  }
  if (param.type === "boolean") return example === "true";
  if (param.type === "integer" || param.type === "number")
    return Number(example);
  return example;
}

interface Written {
  readonly name: string;
  readonly group: string;
  readonly path: string;
  readonly base: string;
  readonly summary: string;
  readonly description: string;
  readonly params: readonly Param[];
  readonly example: Record<string, string | number | boolean>;
}

const skipped: { api: string; path: string; reason: string }[] = [];

function write(api: "free" | "pro", found: readonly Found[]): Written[] {
  const written: Written[] = [];
  const names = new Map<string, string>();
  for (const one of found) {
    const skip = (reason: string) =>
      skipped.push({ api, path: one.path, reason });
    if (api === "free" && BY_HAND.has(one.path)) {
      skip("it is written by hand in provider.ts");
      continue;
    }
    if (api === "free" && TOO_LARGE.has(one.path)) {
      skip("its answer is over the 8 MiB that duang returns");
      continue;
    }
    if (api === "pro" && one.path.includes("{YOUR_API_KEY}")) {
      skip("its key goes at the end of the path");
      continue;
    }
    if (one.method !== "GET") {
      skip("it is not a read");
      continue;
    }
    let name = RENAMED[one.path] ?? nameOf(one.path);
    if (names.has(name)) {
      // The same words with other parts filled in: say which.
      name = `${name}-by-${[...one.path.matchAll(/\{(\w+)\}/g)].map((m) => kebab(m[1] as string)).join("-and-")}`;
    }
    if (names.has(name))
      throw new Error(
        `The name ${name} of ${one.path} is taken by ${names.get(name)}`,
      );
    names.set(name, one.path);
    // A parameter of the overview requests that asks for less is not required: it is how an answer
    // that is not over 8 MiB is asked for, and the operation sends it unless it is told not to.
    const params = one.params.map((param) =>
      /^excludeTotalDataChart/.test(param.name)
        ? { ...param, required: false }
        : param,
    );
    const said =
      one.describes === "" ? name.replaceAll("-", " ") : one.describes;
    const sentence = /^(.+?[.!?])(\s|$)/.exec(said)?.[1] ?? said;
    const description = [
      said,
      one.returns === undefined ? "" : `Returns ${one.returns}`,
    ]
      .filter((part) => part !== "")
      .join(" ");
    written.push({
      name,
      group: one.group,
      path: one.path,
      base: api === "free" ? freeBase(one.path) : "https://pro-api.llama.fi",
      summary: shorten(sentence, 140),
      description: shorten(description, 1000),
      params: params.map((param) =>
        param.name === "metric"
          ? {
              ...param,
              describes:
                "The dimension: fees, liquidations, dexs, derivatives, options, aggregators, bridge-aggregators, bridges, open-interest, normalized-volume or active-users.",
            }
          : param,
      ),
      example:
        EXAMPLES[one.path] ??
        Object.fromEntries(
          params
            .filter((param) => param.required)
            .map((param) => [param.name, exampleOf(param)]),
        ),
    });
  }
  return written;
}

const free = write("free", parse(await text(FREE)));
const pro = write("pro", parse(await text(PRO)));

const directory = new URL("./generated/", import.meta.url);
mkdirSync(directory, { recursive: true });
const HEADER = `// Generated by providers/defillama/generate.ts from ${FREE} and ${PRO}. Do not edit.\n`;
for (const [file, name, rows] of [
  ["free", "free", free],
  ["pro", "pro", pro],
] as const)
  writeFileSync(
    new URL(`${file}.ts`, directory),
    `${HEADER}import type { Written } from "../shared";\n\nexport const ${name}: readonly Written[] = ${JSON.stringify(rows)};\n`,
  );
writeFileSync(
  new URL("skipped.ts", directory),
  `${HEADER}\n/** What is not offered, and why. */\nexport const skipped = ${JSON.stringify(skipped)} as const;\n`,
);
console.log(
  `${free.length} free and ${pro.length} Pro operations, ${skipped.length} left out`,
);
for (const one of skipped)
  console.log(`  ${one.api} ${one.path}: ${one.reason}`);
