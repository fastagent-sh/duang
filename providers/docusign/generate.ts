// Writes the operations of providers/docusign from the Swagger document that Docusign publishes
// for its eSignature REST API (version 2.1).
//
//   bun providers/docusign/generate.ts && bunx biome check --write providers/docusign
//
// The account's base address is part of the paths (`/v2.1/accounts/{accountId}`), and the
// account's own address is the connection's, so it is by the production host that it is reached.
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (OAuth tokens, connect keys, signing secrets) is found by generate-app.ts.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "docusign",
  source: "docusign/OpenAPI-Specifications esignature.rest.swagger-v2.1.json",
  url: "https://raw.githubusercontent.com/docusign/OpenAPI-Specifications/master/esignature.rest.swagger-v2.1.json",
  // The schemas of its recipients, tabs and envelopes are large and shared by many operations.
  shareDefs: true,
});
