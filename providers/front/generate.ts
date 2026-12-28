// Writes the operations of providers/front from the OpenAPI document that Front publishes for its
// Core API (frontapp/front-api-specs).
//
//   bun providers/front/generate.ts && bunx biome check --write providers/front
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API tokens, channel credentials, webhooks' secrets) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "front",
  source: "frontapp/front-api-specs core-api",
  url: "https://raw.githubusercontent.com/frontapp/front-api-specs/main/core-api/core-api.json",
});
