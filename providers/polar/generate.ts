// Writes the operations of providers/polar from the OpenAPI document that Polar publishes for its
// API.
//
//   bun providers/polar/generate.ts && bunx biome check --write providers/polar
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (access tokens, license keys, webhook secrets, customer sessions) is found by
// generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "polar",
  source: "Polar openapi.json",
  url: "https://api.polar.sh/openapi.json",
  prefix: "",
  refuse: ({ path }) =>
    path.startsWith("/v1/customer-portal") || path.startsWith("/v1/oauth2")
      ? "It is for a customer's own session or for OAuth clients, not for the organization's access token"
      : undefined,
});
