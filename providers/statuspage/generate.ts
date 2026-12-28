// Writes the operations of providers/statuspage from the OpenAPI document that Atlassian
// Statuspage's API reference page carries in itself, as JSON.
//
//   bun providers/statuspage/generate.ts && bunx biome check --write providers/statuspage
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, subscribers' tokens) is found by generate-app.ts.
import { generateApp, nameFromPath } from "../generate-app";

const page = await (
  await fetch("https://doers.statuspage.io/api/v1/swagger")
).text();
const at = page.indexOf('"openapi":"3.0.0"');
if (at < 0) throw new Error("the page no longer carries the document");
// The document is the object that holds that member: the nearest opening brace before it whose
// object, up to its closing brace, is one with paths.
const objectAt = (start: number): string | undefined => {
  let depth = 0;
  let inString = false;
  for (let at = start; at < page.length; at++) {
    const char = page[at];
    if (inString) {
      if (char === "\\") at++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return page.slice(start, at + 1);
  }
  return undefined;
};
let document: Record<string, unknown> | undefined;
for (
  let start = page.lastIndexOf("{", at);
  start >= 0 && document === undefined;
  start = page.lastIndexOf("{", start - 1)
) {
  const text = objectAt(start);
  if (text === undefined || !text.includes('"paths"')) continue;
  let decoded: Record<string, unknown> | undefined;
  try {
    decoded = JSON.parse(text) as Record<string, unknown>;
  } catch {
    decoded = undefined;
  }
  if (decoded !== undefined && typeof decoded.paths === "object")
    document = decoded;
}
if (document === undefined)
  throw new Error("the document could not be read from the page");

await generateApp({
  provider: "statuspage",
  source: "doers.statuspage.io/api/v1/swagger",
  // Nearly every path is under a page, which every operation takes as its input.
  rename: ({ method, path }) =>
    path === "/pages/{page_id}"
      ? method === "GET"
        ? "get-page"
        : method === "PUT"
          ? "update-page-put"
          : "update-page"
      : nameFromPath(method, path, /^\/pages\/\{page_id\}/),
  document,
});
