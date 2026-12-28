// Writes the operations of providers/statsig from the OpenAPI document that Statsig publishes for
// its Console API.
//
//   bun providers/statsig/generate.ts && bunx biome check --write providers/statsig
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, SDK keys, the keys of integrations) is found by generate-app.ts.
import { generateApp, nameFromPath } from "../generate-app";

await generateApp({
  provider: "statsig",
  source: "Statsig Console API",
  url: "https://statsigapi.net/openapi/20240601.json",
  ignoreHeaders: ["STATSIG-API-KEY"],
  // The document has no operation ids: the names are made from the method and the path.
  rename: ({ method, path }) => nameFromPath(method, path, /^\/console\/v1/),
});
