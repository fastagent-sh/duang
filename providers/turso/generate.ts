// Writes the operations of providers/turso from the OpenAPI document that Turso publishes for its
// Platform API.
//
//   bun providers/turso/generate.ts && bunx biome check --write providers/turso
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (database auth tokens, API tokens) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "turso",
  source: "Turso Platform API openapi",
  url: "https://raw.githubusercontent.com/tursodatabase/turso-docs/main/api-reference/openapi.json",
});
