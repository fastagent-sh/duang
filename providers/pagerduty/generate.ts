// Writes the operations of providers/pagerduty from the OpenAPI document that PagerDuty publishes
// for its REST API.
//
//   bun providers/pagerduty/generate.ts && bunx biome check --write providers/pagerduty
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "pagerduty",
  source: "PagerDuty api-schema",
  url: "https://raw.githubusercontent.com/PagerDuty/api-schema/main/reference/REST/openapiv3.json",
  ignoreHeaders: ["Accept", "Content-Type"],
});
