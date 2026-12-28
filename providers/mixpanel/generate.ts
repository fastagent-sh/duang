// Writes the operations of providers/mixpanel from the OpenAPI documents that Mixpanel publishes
// for its APIs: the project and organization management API (annotations, experiments, feature
// flags, Lexicon schemas, GDPR requests, service accounts and warehouse connectors), the query
// API and the data pipelines API. Each document has a base address of its own under
// mixpanel.com, which is put in front of its paths. What is sent to the ingestion address (events
// and profiles, which a project token sends) and what is exported from data.mixpanel.com are not
// here.
//
//   bun providers/mixpanel/generate.ts && bunx biome check --write providers/mixpanel
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (service account secrets) is found by generate-app.ts.
import { generateApp, mergeSpecs } from "../generate-app";

const BASE = "https://docs.mixpanel.com/openapi";

await generateApp({
  provider: "mixpanel",
  source: "docs.mixpanel.com openapi/*.openapi.yaml",
  document: await mergeSpecs([
    ...[
      "annotations",
      "experiments",
      "feature-flags-management",
      "gdpr",
      "lexicon-schemas",
      "service-accounts",
      "warehouse-connectors",
    ].map((name) => ({
      url: `${BASE}/${name}.openapi.yaml`,
      pathPrefix: "/api/app",
    })),
    { url: `${BASE}/query.openapi.yaml`, pathPrefix: "/api/query" },
  ]),
  group: ({ path }) =>
    (path.split("/")[3] ?? "other").replace(/^./, (c) => c.toUpperCase()),
});
