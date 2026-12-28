// Writes the operations of providers/calcom from the OpenAPI document that Cal.com publishes for
// its API (version 2).
//
//   bun providers/calcom/generate.ts && bunx biome check --write providers/calcom
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API keys, OAuth clients' secrets, platform keys) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "calcom",
  source: "calcom/cal.com docs openapi v2",
  url: "https://raw.githubusercontent.com/calcom/cal.com/main/docs/api-reference/v2/openapi.json",
  ignoreHeaders: ["Authorization"],
  // The names the document gives are those of the controllers, with a date for the version.
  rename: ({ name }) =>
    name
      .replace(/-controller(-\d{4}-\d{2}-\d{2})?/, "")
      .replace(/^cal-/, "")
      .replace(/-+/g, "-"),
  prepareDocument: (document) => {
    document.servers = [{ url: "https://api.cal.com" }];
  },
});
