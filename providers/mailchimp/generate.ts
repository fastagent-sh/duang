// Writes the operations of providers/mailchimp from the Swagger document that Mailchimp publishes
// for its Marketing API (version 3.0).
//
//   bun providers/mailchimp/generate.ts && bunx biome check --write providers/mailchimp
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, OAuth tokens, webhooks) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "mailchimp",
  source: "Mailchimp Marketing API 3.0 Swagger",
  url: "https://api.mailchimp.com/schema/3.0/Swagger.json",
  prefix: "/3.0",
  remote: true,
});
