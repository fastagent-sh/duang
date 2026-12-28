// Writes the operations of providers/redditads from the OpenAPI document that Reddit publishes for
// its Ads API (version 3).
//
//   bun providers/redditads/generate.ts && bunx biome check --write providers/redditads
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "redditads",
  source: "ads-api.reddit.com/api/v3/openapi.json",
  url: "https://ads-api.reddit.com/api/v3/openapi.json",
});
