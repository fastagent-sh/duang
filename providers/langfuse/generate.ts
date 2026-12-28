// Writes the operations of providers/langfuse from the OpenAPI document that Langfuse publishes for
// its public API.
//
//   bun providers/langfuse/generate.ts && bunx biome check --write providers/langfuse
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, the secrets of LLM connections and integrations) is found by
// generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "langfuse",
  source: "Langfuse openapi",
  url: "https://cloud.langfuse.com/generated/api/openapi.yml",
});
