// Writes the operations of providers/doppler from the reference pages that Doppler publishes for
// its API, each of which carries the OpenAPI definition of one endpoint, with the schemas it uses,
// as a JSON block. The pages are read from the list in the site's `llms.txt`, and their paths are
// put in one document.
//
//   bun providers/doppler/generate.ts && bunx biome check --write providers/doppler
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

type Node = Record<string, unknown>;

const index = await (await fetch("https://docs.doppler.com/llms.txt")).text();
const pages = [
  ...new Set(
    [
      ...index.matchAll(
        /\((https:\/\/docs\.doppler\.com\/reference\/[^)\s]+\.md)\)/g,
      ),
    ].map((one) => one[1] as string),
  ),
];
let document: Node | undefined;
for (const page of pages) {
  const text = await (await fetch(page)).text();
  // The page has other JSON blocks as well, the examples of an answer.
  const found = [...text.matchAll(/```json\n([\s\S]*?)\n```/g)].find((block) =>
    (block[1] as string).startsWith('{\n  "openapi"'),
  );
  if (found === undefined) continue;
  const one = JSON.parse(found[1] as string) as Node;
  if (document === undefined) document = one;
  else {
    // Two pages can be of one path, with different methods.
    const paths = document.paths as Record<string, object>;
    for (const [path, item] of Object.entries(
      one.paths as Record<string, object>,
    ))
      paths[path] = { ...paths[path], ...item };
    const schemas = (one.components as { schemas?: object } | undefined)
      ?.schemas;
    const into = document.components as { schemas?: object } | undefined;
    if (schemas !== undefined && into !== undefined)
      into.schemas = { ...into.schemas, ...schemas };
  }
}
if (document === undefined)
  throw new Error("no reference page carries a definition");

await generateApp({
  provider: "doppler",
  source: "docs.doppler.com reference pages",
  document,
  // The pages carry no tags: a resource is the first word of an operation's name.
  group: ({ name, path }) => {
    const word = (name.split("-")[0] ?? "").replace(
      /^post|^get|^put|^patch|^delete/,
      "",
    );
    return (word || (path.split("/")[2] ?? "other")).replace(/^./, (c) =>
      c.toUpperCase(),
    );
  },
});
