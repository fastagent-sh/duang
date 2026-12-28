// Writes the operations of providers/clickup from the OpenAPI document that ClickUp publishes for
// its API (version 2).
//
//   bun providers/clickup/generate.ts && bunx biome check --write providers/clickup
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (OAuth tokens, webhooks' secrets) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "clickup",
  source: "ClickUp API v2 Reference",
  url: "https://developer.clickup.com/openapi/clickup-api-v2-reference.json",
  prefix: "/api",
  // A task's record carries the token of its public share link; tasks are what the provider is
  // for, so they are kept, and it is said in `limits`.
  keep: ({ path }) =>
    /^\/api\/v2\/(list\/\{list_id\}\/task|task\/\{task_id\})$/.test(path),
  ignoreHeaders: ["Authorization"],
});
