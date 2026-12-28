// Writes the operations of providers/asana from the OpenAPI document that Asana publishes for its
// API.
//
//   bun providers/asana/generate.ts && bunx biome check --write providers/asana
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "asana",
  source: "Asana asana_oas.yaml",
  url: "https://raw.githubusercontent.com/Asana/openapi/master/defs/asana_oas.yaml",
  prefix: "",
});
