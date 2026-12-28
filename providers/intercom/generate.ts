// Writes the operations of providers/intercom from the OpenAPI document that Intercom publishes
// for its REST API (version 2.11).
//
//   bun providers/intercom/generate.ts && bunx biome check --write providers/intercom
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "intercom",
  source: "Intercom API 2.11",
  url: "https://raw.githubusercontent.com/intercom/Intercom-OpenAPI/main/descriptions/2.11/api.intercom.io.yaml",
  ignoreHeaders: ["Intercom-Version"],
  read: (name) => /^search-|^(list|get)-/.test(name),
});
