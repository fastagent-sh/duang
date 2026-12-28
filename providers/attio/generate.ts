// Writes the operations of providers/attio from the OpenAPI document that Attio publishes for its
// API.
//
//   bun providers/attio/generate.ts && bunx biome check --write providers/attio
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (webhooks' secrets) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "attio",
  source: "Attio openapi",
  url: "https://api.attio.com/openapi/api",
  prefix: "",
  // Its words are those of finding a person's email, which the data providers are for.
  refuse: ({ path }) =>
    /email/.test(path)
      ? "It is about email, which the discovery of people's emails is for"
      : undefined,
  // POST operations that only read: the queries over records and entries.
  read: [
    "list-records",
    "list-entries",
    "list-activity-records",
    "search-records",
    "query-sql",
  ],
  // The document has no operation ids, so the names are made from the paths; its summaries say it
  // better.
  rename: ({ summary }) =>
    summary
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || undefined,
});
