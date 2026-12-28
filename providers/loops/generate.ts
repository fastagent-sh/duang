// Writes the operations of providers/loops from the OpenAPI document that Loops publishes for its
// API.
//
//   bun providers/loops/generate.ts && bunx biome check --write providers/loops
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "loops",
  examples: {
    "update-contact": { body: { email: "ana@example.com", firstName: "Ana" } },
  },
  source: "Loops OpenAPI Spec",
  url: "https://app.loops.so/openapi.json",
});
