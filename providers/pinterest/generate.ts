// Writes the operations of providers/pinterest from the OpenAPI document that Pinterest publishes
// for its REST API (version 5).
//
//   bun providers/pinterest/generate.ts && bunx biome check --write providers/pinterest
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (the OAuth exchange, tokens) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "pinterest",
  source: "Pinterest api-description v5",
  url: "https://raw.githubusercontent.com/pinterest/api-description/main/v5/openapi.yaml",
  prefix: "/v5",
});
