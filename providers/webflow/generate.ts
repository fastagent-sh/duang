// Writes the operations of providers/webflow from the OpenAPI document that Webflow publishes for
// its Data API (version 2).
//
//   bun providers/webflow/generate.ts && bunx biome check --write providers/webflow
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API tokens, webhooks' secrets) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "webflow",
  source: "developers.webflow.com openapi/api-reference.json",
  url: "https://developers.webflow.com/openapi/api-reference.json",
  // These are filters sent as objects, which are not sent; the operations are kept without them.
  dropParameters: [
    "createdOn",
    "lastUpdated",
    "lastPublished",
    "filter",
    "timeseries",
  ],
});
