// Writes the operations of providers/honeycomb from the OpenAPI document that Honeycomb publishes
// for its API.
//
//   bun providers/honeycomb/generate.ts && bunx biome check --write providers/honeycomb
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, the secrets of recipients) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "honeycomb",
  examples: {
    "create-trigger": {
      datasetSlug: "example",
      body: {
        name: "Example",
        query_id: "abc123",
        frequency: 900,
        threshold: { op: ">", value: 1 },
      },
    },
  },
  source: "Honeycomb api.yaml",
  url: "https://api.honeycomb.io/api.yaml",
});
