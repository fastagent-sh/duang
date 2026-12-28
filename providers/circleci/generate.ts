// Writes the operations of providers/circleci from the OpenAPI document that CircleCI publishes
// for its API v2.
//
//   bun providers/circleci/generate.ts && bunx biome check --write providers/circleci
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (contexts' environment variables, project API tokens, checkout keys, personal
// tokens) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "circleci",
  source: "CircleCI api v2 openapi",
  url: "https://circleci.com/api/v2/openapi.json",
  prefix: "/api/v2",
});
