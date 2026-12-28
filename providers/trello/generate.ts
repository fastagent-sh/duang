// Writes the operations of providers/trello from the OpenAPI document that Atlassian publishes for
// the Trello REST API.
//
//   bun providers/trello/generate.ts && bunx biome check --write providers/trello
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (tokens, webhooks, the app's keys) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "trello",
  source: "Trello REST API swagger.v3",
  url: "https://developer.atlassian.com/cloud/trello/swagger.v3.json",
  dropParameters: ["key", "token"],
  refuse: ({ path }) =>
    /\/(emails?|emailKey)/i.test(path) || /email/i.test(path)
      ? "It is about email addresses, which the discovery of people's emails is for"
      : undefined,
});
