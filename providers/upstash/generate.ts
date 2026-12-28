// Writes the operations of providers/upstash from the OpenAPI document that Upstash publishes for
// its Developer API (Redis databases, Vector indexes, QStash and teams).
//
//   bun providers/upstash/generate.ts && bunx biome check --write providers/upstash
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (a database's password and REST token, QStash tokens and signing keys) is found by
// generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "upstash",
  source: "upstash.com/docs/devops/developer-api/openapi.yaml",
  url: "https://upstash.com/docs/devops/developer-api/openapi.yaml",
});
