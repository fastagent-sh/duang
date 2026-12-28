// Writes the operations of providers/lemlist from the OpenAPI document that lemlist publishes for
// its API (version 2).
//
//   bun providers/lemlist/generate.ts && bunx biome check --write providers/lemlist
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "lemlist",
  source: "developer.lemlist.com api-reference/openapi/v2.json",
  url: "https://developer.lemlist.com/api-reference/openapi/v2.json",
});
