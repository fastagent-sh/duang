// Writes the operations of providers/beehiiv from the OpenAPI document that beehiiv publishes for
// its API (version 2).
//
//   bun providers/beehiiv/generate.ts && bunx biome check --write providers/beehiiv
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "beehiiv",
  source: "developers.beehiiv.com openapi/api-reference.json",
  url: "https://developers.beehiiv.com/openapi/api-reference.json",
});
