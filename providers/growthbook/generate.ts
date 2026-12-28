// Writes the operations of providers/growthbook from the OpenAPI document that GrowthBook
// publishes for its REST API.
//
//   bun providers/growthbook/generate.ts && bunx biome check --write providers/growthbook
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (SDK connections' keys, API keys, webhook secrets) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "growthbook",
  source: "GrowthBook REST API",
  url: "https://api.growthbook.io/api/v1/openapi.yaml",
  prefix: "/api",
});
