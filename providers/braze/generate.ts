// Writes the operations of providers/braze from the OpenAPI document that APIs.guru keeps for the
// Braze REST API.
//
//   bun providers/braze/generate.ts && bunx biome check --write providers/braze
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "braze",
  source: "Braze REST API (APIs.guru)",
  url: "https://api.apis.guru/v2/specs/braze.com/1.0.0/openapi.json",
  ignoreHeaders: ["Authorization", "Content-Type"],
  prepareDocument: (document) => {
    document.servers = [{ url: "https://rest.iad-01.braze.com" }];
  },
});
