// Writes the operations of providers/bright-data that are not written by hand, from the pages of
// Bright Data's documentation.
//
//   bun providers/bright-data/generate.ts && bunx biome check --write providers/bright-data
//
// Bright Data publishes no OpenAPI document of its own, but the page of each endpoint of its
// documentation (a Mintlify site) carries the document for that endpoint, so `fetchMintlify`
// reads them from the sitemap and puts them together. Only the English pages are read: the
// Chinese ones have the same addresses under another path, and some pages of the English site
// carry Chinese text. What is read is the Scraper API's management of a collection: its progress,
// the snapshot that it makes, the snapshots there are, and the scrapers that can be used. Left out,
// and written in generated/skipped.ts, is where a snapshot goes next, which is a delivery to
// storage of the team's own or to a webhook that a team's agent does not have. What starts a
// collection or runs a scraper is written by hand in provider.ts, because the pages for it carry
// the input and the output of one scraper each, and the input of the request is the scraper's.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { compileProvider } from "@duang-ai/engine/compile";
import type { Json } from "@duang-ai/engine/definition";
import { withoutRealExamples } from "../anonymize";
import { fetchMintlify, generate } from "../generate-openapi";
import { type Scraper, scraperOperation } from "./scraper";

const document = await fetchMintlify(
  "https://docs.brightdata.com/sitemap.xml",
  /^https:\/\/docs\.brightdata\.com\/api-reference\/(?:scrapers\/(?:management-apis\/|delivery-apis\/download-snapshot)|marketplace-dataset-api\/|business-search\/|archive-api\/|scraper-studio-api\/|media-data-api\/|rest-api\/(?:serp|unlocker)\/get-)/,
);

/** An operation id said in words: `getScrapeProgress` is "Scrape progress". */
function words(id: string): string {
  const said = id
    .replace(/^(?:get|list)(?=[A-Z])/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** What the first part of a path is about. The paths of `/datasets/v3` are the collections. */
const GROUPS: Record<string, string> = {
  datasets: "Collections",
  dca: "Scraper Studio",
  search: "Business search",
  webarchive: "Web archive",
  serp: "Unlocker and SERP",
  unblocker: "Unlocker and SERP",
};

/** Ids that are said as a person would ask for them. */
const RENAMED: Record<string, string> = {
  "/webarchive/search/{search_id}": "web-archive-search-status",
  "/webarchive/dump/{dump_id}": "web-archive-dump-status",
  "/webarchive/searches": "list-web-archive-searches",
  "/webarchive/dumps": "list-web-archive-dumps",
  "/webarchive/search": "run-web-archive-search",
};

generate({
  provider: "bright-data",
  // The pages give no summary, and the start of their description is long: the title is the
  // operation's id in words, and what follows is the description's first sentence if it fits.
  prepare: (operation) => {
    if (typeof operation.operationId !== "string") return;
    const title = words(operation.operationId);
    const first =
      String(operation.description ?? "").split(/(?<=\.)\s/)[0] ?? "";
    operation.summary =
      `${title}: ${first}`.length <= 140 ? `${title}: ${first}` : title;
  },
  source: "the pages of https://docs.brightdata.com/api-reference",
  document,
  place: (found) => {
    if (/deliver|destination/.test(found.path))
      return { skip: "It is about where a snapshot is delivered to" };
    if (
      found.method === "DELETE" ||
      /automate_template|refactor_template|auto_self_healing|cancel_automation|resume_automation_job/.test(
        found.path,
      )
    )
      return {
        skip: "It builds, repairs or removes a scraper of the team's own",
      };
    if (found.path === "/dca/collector")
      return { skip: "It is about where a scraper delivers to" };
    if (
      found.path.startsWith("/datasets/") &&
      !found.path.startsWith("/datasets/v3")
    )
      return "Dataset marketplace";
    return GROUPS[found.path.split("/")[1] ?? ""] ?? "Collections";
  },
  rename: (found) =>
    RENAMED[found.path] ?? found.name.replace(/^(?:get|post)-/, ""),
});

// The pre-built scrapers: the page of each has its own scraper's `dataset_id`, the title and the
// sentence that say what it collects, the fields of an item of its input and an input that works.
// `scrape` runs any scraper by its id; these are the ones that the documentation names, each as an
// operation of its own, so that what a scraper takes and what it is for are there to be found. A
// page that does not give all of that, such as one for several scrapers, is left out with why.
const index = await (
  await fetch("https://docs.brightdata.com/sitemap.xml")
).text();
const GROUPS_OF_SCRAPERS: Record<string, string> = {
  "social-media-apis": "Social media scrapers",
  "e-commerce-apis": "E-commerce scrapers",
  "search-engines-apis": "Search engine scrapers",
  "ai-search-apis": "AI search scrapers",
  "web-content-apis": "Web content scrapers",
};
const pages = [
  ...new Set(
    [
      ...index.matchAll(
        /<loc>(https:\/\/docs\.brightdata\.com\/api-reference\/scrapers\/([a-z-]+)\/[^<]+)<\/loc>/g,
      ),
    ]
      .filter((one) => GROUPS_OF_SCRAPERS[one[2] as string] !== undefined)
      .map((one) => `${one[1]}.md`),
  ),
].sort();

/** The text of a page, unescaped: Mintlify writes `\_` and `\*` where the page has `_` and `*`. */
const plain = (text: string) => text.replace(/\\([_*[\]()#`])/g, "$1");

/** The default of a parameter that a page names, such as `(default: discover_new)`. */
function defaultOf(page: string, name: string): string | undefined {
  const found = new RegExp(
    `\\*\\*${name.replace("_", "\\\\?_")}\\*\\*[^\\n]*\\(default: ([^)]+)\\)`,
  ).exec(page);
  return found?.[1]?.trim();
}

const scrapers: Scraper[] = [];
const left: { page: string; reason: string }[] = [];
const taken = new Set<string>();
let next = 0;
const texts: string[] = [];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let at = next++; at < pages.length; at = next++)
      texts[at] = await (await fetch(pages[at] as string)).text();
  }),
);
for (const [at, address] of pages.entries()) {
  const name = (address.split("/").pop() as string).replace(/\.md$/, "");
  const group = GROUPS_OF_SCRAPERS[
    address.split("/").at(-2) as string
  ] as string;
  const page = plain(texts[at] as string);
  const skip = (reason: string) => left.push({ page: name, reason });
  const title = /^# (.+)$/m.exec(page)?.[1]?.trim();
  const sentence = /^# .+\n\n> (.+)$/m.exec(page)?.[1]?.trim();
  const datasetId = /Must be set to `(gd_[a-z0-9]+)`/.exec(page)?.[1];
  if (
    title === undefined ||
    sentence === undefined ||
    datasetId === undefined
  ) {
    skip("It is not the page of one scraper");
    continue;
  }
  const body = page.slice(page.indexOf("## Request Body"));
  const example = /#### Example\s+```json[^\n]*\n([\s\S]*?)\n```/.exec(
    body,
  )?.[1];
  let items: Json[] | undefined;
  try {
    const parsed = example === undefined ? undefined : JSON.parse(example);
    items = Array.isArray(parsed?.input) ? parsed.input : undefined;
  } catch {
    items = undefined;
  }
  if (items === undefined || items.length === 0) {
    skip("It has no input that works");
    continue;
  }
  const properties: Record<string, { type?: string; description: string }> = {};
  const required: string[] = [];
  const listed = body.slice(
    body.indexOf("**properties**") < 0
      ? body.length
      : body.indexOf("**properties**"),
    body.indexOf("#### Example") < 0
      ? body.length
      : body.indexOf("#### Example"),
  );
  for (const one of listed.matchAll(
    /^\*\*([A-Za-z0-9_]+)\*\* `([^`]+)`( \*required\*)?\n\n([^\n]+)/gm,
  )) {
    const [, field, type, must, description] = one;
    properties[field as string] = {
      ...(type === undefined ? {} : { type }),
      description: (description as string).slice(0, 300),
    };
    if (must !== undefined) required.push(field as string);
  }
  if (taken.has(name)) {
    skip("Its name is taken");
    continue;
  }
  let scraper: Scraper = {
    name,
    group,
    title,
    // Without the part that says which request it is, which the operation's own text says.
    description: sentence
      .replace(
        /\s*Calls the POST \/datasets\/v3\/scrape endpoint and returns a snapshot ID\.$/,
        "",
      )
      .replace(
        /\s*Send POST \/datasets\/v3\/scrape with dataset_id gd_[a-z0-9]+\.$/,
        "",
      ),
    datasetId,
    ...(defaultOf(page, "type") === "discover_new"
      ? { type: "discover_new" }
      : {}),
    ...(defaultOf(page, "discover_by") === undefined ||
    defaultOf(page, "type") !== "discover_new"
      ? {}
      : { discoverBy: defaultOf(page, "discover_by") as string }),
    properties,
    required,
    example: items,
  };
  // An input that the page gives must be one that the operation takes. Where it is not, for a
  // type that the page names wrongly, the fields are left without one.
  const accepts = (one: Scraper) => {
    compileProvider({
      name: "example",
      hosts: ["https://example.invalid"],
      operations: [scraperOperation(one)],
    });
  };
  try {
    accepts(scraper);
  } catch {
    scraper = {
      ...scraper,
      properties: Object.fromEntries(
        Object.entries(scraper.properties).map(([field, one]) => [
          field,
          { description: one.description },
        ]),
      ),
    };
    try {
      accepts(scraper);
    } catch (error) {
      skip(`Its input is not accepted: ${String(error).slice(0, 120)}`);
      continue;
    }
  }
  // What tells one scraper from another in a request is its `dataset_id` and, for one that
  // discovers, how. A page with the same of both as an earlier one is that scraper with another
  // input, which `scrape` takes as well, and two operations with one address would be ambiguous.
  const same = scrapers.find(
    (one) =>
      one.datasetId === scraper.datasetId &&
      one.type === scraper.type &&
      one.discoverBy === scraper.discoverBy,
  );
  if (same !== undefined) {
    skip(`It is the scraper of ${same.name}, with another input`);
    continue;
  }
  taken.add(name);
  scrapers.push(scraper);
}

// A scraper that discovers has the address of the one that collects by URL with a `type` and a
// `discover_by` added, which the engine does not tell from it. The collecting one is the operation;
// the ways it discovers are said in its notes, and `scrape` runs them.
const operations: Scraper[] = [];
for (const one of scrapers) {
  if (one.type !== "discover_new") {
    operations.push(one);
    continue;
  }
  const collects = scrapers.find(
    (other) => other.datasetId === one.datasetId && other.type === undefined,
  );
  if (collects === undefined) {
    operations.push(one);
    continue;
  }
  left.push({
    page: one.name,
    reason: `It is a way that ${collects.name} discovers, which scrape runs`,
  });
}
for (const one of operations) {
  const found = scrapers
    .filter(
      (other) =>
        other.datasetId === one.datasetId &&
        other.type === "discover_new" &&
        other.discoverBy !== undefined &&
        one.type === undefined,
    )
    .map((other) => ({
      discoverBy: other.discoverBy as string,
      title: other.title,
    }));
  if (found.length > 0) (one as { discovers?: unknown }).discovers = found;
}

writeFileSync(
  resolve(import.meta.dirname, "generated", "scrapers.ts"),
  withoutRealExamples(
    "providers/bright-data/generated/scrapers.ts",
    `// Generated by providers/bright-data/generate.ts from the pages of https://docs.brightdata.com/api-reference/scrapers. Do not edit.\nimport type { Scraper } from "../scraper";\n\nexport const scrapers: readonly Scraper[] = ${JSON.stringify(operations, null, 2)};\n\nexport const scrapersLeftOut: readonly { readonly page: string; readonly reason: string }[] = ${JSON.stringify(left, null, 2)};\n`,
  ),
);
console.log(
  `bright-data scrapers: ${scrapers.length}, ${left.length} left out`,
);
for (const one of left) console.log(`  ${one.page}: ${one.reason}`);
