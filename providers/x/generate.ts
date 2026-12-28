// Writes the operations of providers/x from the OpenAPI document that X publishes for its API
// (version 2).
//
//   bun providers/x/generate.ts && bunx biome check --write providers/x
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (OAuth tokens, webhooks' secrets) is found by generate-app.ts.
import { generateApp } from "../generate-app";
import { summaries } from "./summaries";

await generateApp({
  provider: "x",
  summaries,
  source: "X API v2 openapi",
  url: "https://api.x.com/2/openapi.json",
  // Streams and the like are a connection kept open, not a request and an answer.
  refuse: ({ path }) =>
    /\/stream(\/|$)|\/webhooks|\/oauth2/.test(path)
      ? "It is a stream kept open, a webhook, or the OAuth exchange, not a request and an answer"
      : undefined,
});
