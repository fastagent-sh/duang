// Writes the operations of providers/partnerstack from the reference pages that PartnerStack
// publishes for its Vendor API, each of which carries the OpenAPI definition of one endpoint (see
// fetchReferencePages).
//
//   bun providers/partnerstack/generate.ts && bunx biome check --write providers/partnerstack
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential is found by generate-app.ts.
import {
  fetchReferencePages,
  generateApp,
  nameFromPath,
} from "../generate-app";

await generateApp({
  provider: "partnerstack",
  source: "docs.partnerstack.com reference pages",
  rename: ({ method, path }) => nameFromPath(method, path, /^\/v2/),
  document: await fetchReferencePages(
    "https://docs.partnerstack.com/llms.txt",
    /docs\.partnerstack\.com\/reference\//,
  ),
});
