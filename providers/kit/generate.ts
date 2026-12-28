// Writes the operations of providers/kit from the OpenAPI document that Kit publishes for its API
// (version 4).
//
//   bun providers/kit/generate.ts && bunx biome check --write providers/kit
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, OAuth tokens, webhooks) is found by generate-app.ts.
import { generateApp, nameFromPath } from "../generate-app";

await generateApp({
  provider: "kit",
  source: "developers.kit.com v4.json",
  url: "https://developers.kit.com/api-reference/v4.json",
  // The names are made from the method and the path.
  rename: ({ method, path }) => nameFromPath(method, path, /^\/v4/),
});
