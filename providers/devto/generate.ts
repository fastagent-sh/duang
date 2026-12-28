// Writes the operations of providers/devto from the OpenAPI document that Forem, the software DEV
// runs on, publishes for its API (version 1).
//
//   bun providers/devto/generate.ts && bunx biome check --write providers/devto
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys) is found by generate-app.ts.
import { generateApp } from "../generate-app";
import { summaries } from "./summaries";

await generateApp({
  provider: "devto",
  summaries,
  source: "forem/forem swagger/v1/api_v1.json",
  url: "https://raw.githubusercontent.com/forem/forem/main/swagger/v1/api_v1.json",
});
