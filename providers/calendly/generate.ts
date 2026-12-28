// Writes the operations of providers/calendly from the OpenAPI document that Calendly publishes for
// its API (version 2).
//
//   bun providers/calendly/generate.ts && bunx biome check --write providers/calendly
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (OAuth tokens, webhooks' signing keys) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "calendly",
  source: "developer.calendly.com openapi/calendly-api.yaml",
  url: "https://developer.calendly.com/openapi/calendly-api.yaml",
  // A scheduled event's location can carry the password of its video meeting; the events are what
  // the provider is for, so they are kept, and it is said in `limits`.
  keep: ({ path }) => /^\/scheduled_events(\/\{uuid\})?$/.test(path),
});
