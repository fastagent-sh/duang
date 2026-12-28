// Writes the operations of providers/planetscale from the Swagger document that PlanetScale
// publishes for its API.
//
//   bun providers/planetscale/generate.ts && bunx biome check --write providers/planetscale
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (a branch's passwords, service tokens, a connection) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "planetscale",
  source: "PlanetScale openapi-spec",
  url: "https://api.planetscale.com/v1/openapi-spec",
  prefix: "/v1",
});
