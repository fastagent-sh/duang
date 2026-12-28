// Writes the operations of providers/figma from the OpenAPI document that Figma publishes for its
// REST API (figma/rest-api-spec).
//
//   bun providers/figma/generate.ts && bunx biome check --write providers/figma
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (webhooks, which carry a passcode, and the OAuth exchange) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "figma",
  source: "figma/rest-api-spec openapi",
  url: "https://raw.githubusercontent.com/figma/rest-api-spec/main/openapi/openapi.yaml",
  // The variables of a file are design variables, not secrets.
  keep: ({ path }) => /\/variables/.test(path),
  refuse: ({ path }) =>
    /webhook/.test(path)
      ? "A webhook carries a passcode, which is a credential"
      : undefined,
});
