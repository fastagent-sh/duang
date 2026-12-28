// Writes the operations of providers/the-companies-api from the OpenAPI document that The Companies
// API publishes for itself at api.thecompaniesapi.com/v2/openapi.
//
//   bun providers/the-companies-api/generate.ts && bunx biome check --write providers/the-companies-api
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts. Its searches, counts and questions are sometimes POST
// requests, for a filter too long for a query, and only read. Asking the API to run an action (an
// enrichment of a list of companies, or of a segment), retrying one, and exporting analytics each
// spend credits and start work, so they are writes.
import { generateApp } from "../generate-app";

await generateApp({
  provider: "the-companies-api",
  source: "The Companies API OpenAPI Spec",
  url: "https://api.thecompaniesapi.com/v2/openapi",
  read: [
    "search-companies-post",
    "count-companies-post",
    "fetch-companies-in-list-post",
    "ask-company",
    "product-prompt",
    "prompt-to-segmentation",
  ],
  // The only field that looks like a credential is `hasPassword` of a user, a boolean that says
  // whether the member has set one, so everything it is found in is kept.
  keep: () => true,
  refuse: (found) =>
    found.path === "/" || found.path === "/v2/openapi"
      ? "It is the API's own health check or description, not data"
      : undefined,
});
