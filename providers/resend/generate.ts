// Writes the operations of providers/resend from the OpenAPI document that Resend publishes for
// its API.
//
//   bun providers/resend/generate.ts && bunx biome check --write providers/resend
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (the API keys, a webhook's signing secret) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "resend",
  source: "Resend openapi",
  url: "https://raw.githubusercontent.com/resend/resend-openapi/main/resend.yaml",
});
