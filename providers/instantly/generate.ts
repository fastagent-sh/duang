// Writes the operations of providers/instantly from the OpenAPI document that Instantly publishes
// for its API (version 2).
//
//   bun providers/instantly/generate.ts && bunx biome check --write providers/instantly
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, the passwords of sending accounts) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "instantly",
  source: "Instantly API v2 openapi",
  url: "https://api.instantly.ai/openapi/api_v2.json",
});
