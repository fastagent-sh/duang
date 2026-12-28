// Writes the operations of providers/artificial-analysis from the OpenAPI document that Artificial
// Analysis publishes for its API (version 2).
//
//   bun providers/artificial-analysis/generate.ts && bunx biome check --write providers/artificial-analysis
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. Every operation but one is a read.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "artificial-analysis",
  source: "Artificial Analysis API OpenAPI Spec",
  url: "https://artificialanalysis.ai/api/v2/openapi",
  refuse: (found) =>
    found.path === "/api/v2/critpt/evaluate"
      ? "It grades code for a benchmark, for the labs that Artificial Analysis approves, and is not data"
      : undefined,
});
