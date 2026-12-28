// Writes the operations of providers/postiz from the reference pages that Postiz publishes for its
// public API, each of which carries the OpenAPI definition of one endpoint (see
// fetchReferencePages). Only Postiz Cloud is served: a self-hosted instance has an address of its
// own.
//
//   bun providers/postiz/generate.ts && bunx biome check --write providers/postiz
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { fetchReferencePages, generateApp } from "../generate-app";

await generateApp({
  provider: "postiz",
  source: "docs.postiz.com reference pages",
  document: await fetchReferencePages(
    "https://docs.postiz.com/llms.txt",
    /docs\.postiz\.com\/public-api\//,
  ),
});
