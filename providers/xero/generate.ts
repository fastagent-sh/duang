// Writes the operations of providers/xero from the OpenAPI document that Xero publishes for its
// Accounting API.
//
//   bun providers/xero/generate.ts && bunx biome check --write providers/xero
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "xero",
  source: "XeroAPI/Xero-OpenAPI xero_accounting",
  url: "https://raw.githubusercontent.com/XeroAPI/Xero-OpenAPI/master/xero_accounting.yaml",
  group: ({ path }) => path.split("/")[1] ?? "Other",
  refuse: ({ path }) =>
    /\/Attachments|\/Files/.test(path)
      ? "It uploads a file, which takes a binary body"
      : undefined,
});
