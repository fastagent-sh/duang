// Writes the operations of providers/mercury from the reference pages that Mercury publishes for
// its API, each of which carries the OpenAPI definition of one endpoint, with the schemas it uses,
// as a JSON block. The pages are read from the list in the site's `llms.txt`, and their paths are
// put in one document.
//
//   bun providers/mercury/generate.ts && bunx biome check --write providers/mercury
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

type Node = Record<string, unknown>;

const index = await (await fetch("https://docs.mercury.com/llms.txt")).text();
const pages = [
  ...new Set(
    [
      ...index.matchAll(
        /\((https:\/\/docs\.mercury\.com\/reference\/[^)\s]+\.md)\)/g,
      ),
    ].map((one) => one[1] as string),
  ),
];
let document: Node | undefined;
for (const page of pages) {
  const text = await (await fetch(page)).text();
  // The page has other JSON blocks as well, the examples of an answer.
  const found = [...text.matchAll(/```json\n([\s\S]*?)\n```/g)].find((block) =>
    (block[1] as string).startsWith('{\n  "components"'),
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
    Object.assign(
      (document.components as { schemas: object }).schemas,
      (one.components as { schemas: object }).schemas,
    );
  }
}
if (document === undefined)
  throw new Error("no reference page carries a definition");

await generateApp({
  provider: "mercury",
  source: "docs.mercury.com reference pages",
  document,
});
