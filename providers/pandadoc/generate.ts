// Writes the operations of providers/pandadoc from the OpenAPI document that PandaDoc publishes
// for its public API.
//
//   bun providers/pandadoc/generate.ts && bunx biome check --write providers/pandadoc
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, OAuth tokens, webhook shared keys) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "pandadoc",
  source: "PandaDoc/pandadoc-openapi-specification openapi.json",
  url: "https://raw.githubusercontent.com/PandaDoc/pandadoc-openapi-specification/HEAD/openapi.json",
});
