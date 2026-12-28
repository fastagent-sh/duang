// Writes the operations of providers/crunchbase from the OpenAPI documents that Crunchbase's
// reference publishes, one on the page of each endpoint.
//
//   bun providers/crunchbase/generate.ts && bunx biome check --write providers/crunchbase
//
// Crunchbase sells its API in packages (Firmographics, Core Financials, Advanced Financials,
// Predictions & Insights, Predictions Only, Insights Only), and the reference has a section for
// each, whose pages carry the same endpoints with the fields of that package. The Predictions &
// Insights package has the most of them, which a key of a lesser package is refused where it has
// no access, so its pages are the ones read. The pages are put in one document: the paths of all,
// and the components of all, since each page carries only the ones its endpoint uses.
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. Every operation is a GET, or a POST that searches.
import { parse } from "yaml";
import { generateApp } from "../generate-app";

const LLMS = "https://data.crunchbase.com/llms.txt";
const SECTION = "## API reference: Predictions & Insights package";

type Node = Record<string, unknown>;

const index = await (await fetch(LLMS)).text();
const start = index.indexOf(SECTION);
if (start < 0) throw new Error(`${SECTION} is not in ${LLMS}`);
const rest = index.slice(start + SECTION.length);
const section = rest.slice(0, rest.search(/\n## /));
const pages = [
  ...new Set(
    [...section.matchAll(/\((https:\/\/[^)\s]+\.md)\)/g)].map(
      (one) => one[1] as string,
    ),
  ),
].filter((page) => !/getopenapispec/.test(page));

async function read(page: string): Promise<Node | undefined> {
  const text = await (await fetch(page)).text();
  for (const block of text.matchAll(/`{3,}json[^\n]*\n([\s\S]*?)\n`{3,}/g)) {
    const parsed = parse(block[1] as string, { maxAliasCount: -1 }) as Node;
    if (typeof parsed?.openapi === "string") return parsed;
  }
  return undefined;
}

const documents: (Node | undefined)[] = [];
for (let at = 0; at < pages.length; at += 12)
  documents.push(
    ...(await Promise.all(pages.slice(at, at + 12).map((page) => read(page)))),
  );

let document: Node | undefined;
for (const one of documents) {
  if (one === undefined) continue;
  if (document === undefined) {
    document = one;
    continue;
  }
  const paths = document.paths as Record<string, object>;
  for (const [path, item] of Object.entries(
    one.paths as Record<string, object>,
  ))
    paths[path] = { ...paths[path], ...item };
  // A page carries the components that its own endpoint uses, so those of all are put together.
  const into = (document.components ?? {}) as Record<string, object>;
  for (const [kind, group] of Object.entries(
    (one.components ?? {}) as Record<string, object>,
  ))
    into[kind] = { ...group, ...into[kind] };
  document.components = into;
}
if (document === undefined) throw new Error("no page carries a definition");

const kebab = (id: string): string =>
  id.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

/**
 * An input for each search, which the document's schema is too loose to make one of: the first
 * column of its entity (`identifier` where it has one) and no criteria, which is every row.
 */
const schemas = (document.components as { schemas: Record<string, Node> })
  .schemas;
/** A schema with its `$ref` followed. */
const ref = (node: unknown): Node | undefined => {
  let at = node as Node | undefined;
  while (typeof at?.$ref === "string")
    at = schemas[(at.$ref as string).split("/").at(-1) as string];
  return at;
};
/** Every property of that name in a schema, and in the schemas it is made of. */
function properties(node: unknown, name: string): Node[] {
  const at = ref(node);
  const own = (at?.properties as Record<string, Node> | undefined)?.[name];
  return [
    ...(own === undefined ? [] : [own]),
    ...((at?.allOf as Node[] | undefined) ?? []).flatMap((part) =>
      properties(part, name),
    ),
  ];
}
const examples: Record<string, Record<string, unknown>> = {};
for (const [path, item] of Object.entries(
  document.paths as Record<string, Node>,
)) {
  const post = (item as { post?: Node }).post;
  if (!path.startsWith("/data/searches/") || post === undefined) continue;
  const body = (
    (post.requestBody as Node).content as Record<string, { schema: Node }>
  )["application/json"]?.schema;
  const columns = properties(body, "field_ids")
    .map((one) => ref(ref(one)?.items)?.enum as string[] | undefined)
    .find((one) => one !== undefined);
  const column = columns?.includes("identifier") ? "identifier" : columns?.[0];
  if (column === undefined) continue;
  examples[kebab(post.operationId as string)] = {
    body: { field_ids: [column], query: [], limit: 10 },
  };
}

await generateApp({
  provider: "crunchbase",
  source: "Crunchbase reference, Predictions & Insights package",
  document,
  shareDefs: true,
  examples,
  // Every search is a POST that only reads.
  read: () => true,
  group: (found) =>
    found.path.startsWith("/data/searches/")
      ? "Search"
      : found.path.startsWith("/data/autocompletes")
        ? "Autocomplete"
        : found.path.startsWith("/data/deleted_entities")
          ? "Deleted entities"
          : found.path.startsWith("/data/entities")
            ? "Entities"
            : "Metadata",
});
