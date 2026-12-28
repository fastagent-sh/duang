// Writes the operations of providers/google-analytics from the discovery documents that Google
// publishes for the Google Analytics Data API (version 1beta) and the Google Analytics Admin API
// (version 1beta), which generate-app.ts reads as OpenAPI documents.
//
//   bun providers/google-analytics/generate.ts && bunx biome check --write providers/google-analytics
//
// The connection asks only to read (`analytics.readonly`), so what is kept of the Admin API is its
// reads, and of the Data API its reports; what changes a property is left out. What is left out is
// written in generated/skipped.ts with the reason; what takes or gives a credential is found by
// generate-app.ts.
import { generateApp, mergeSpecs } from "../generate-app";

const DATA =
  "https://analyticsdata.googleapis.com/$discovery/rest?version=v1beta";
const ADMIN =
  "https://analyticsadmin.googleapis.com/$discovery/rest?version=v1beta";
/** In front of the paths of the Data API, which tells its operations from the Admin API's. */
const DATA_PATH = "/data";

await generateApp({
  provider: "google-analytics",
  // What the document's descriptions leave unsaid, for the reports a person asks for most.
  examples: {
    "properties.run-report": {
      propertyId: "123456789",
      body: {
        dateRanges: [{ startDate: "28daysAgo", endDate: "today" }],
        dimensions: [{ name: "sessionDefaultChannelGroup" }],
        metrics: [{ name: "sessions" }, { name: "activeUsers" }],
      },
    },
    "properties.run-realtime-report": {
      propertyId: "123456789",
      body: {
        dimensions: [{ name: "country" }],
        metrics: [{ name: "activeUsers" }],
      },
    },
  },
  // Every report is a POST that only reads.
  read: (name) =>
    /^properties\.(run-|batch-run-|check-)/.test(name) ||
    name === "properties.audience-exports.query",
  // The Data API's operations are the ones of a property, which the Admin API's are too: they are
  // named without the word, and told from the Admin API's by their path.
  rename: ({ name, path }) =>
    path.startsWith(DATA_PATH) ? name.replace(/^properties\./, "") : undefined,
  source:
    "Google Analytics Data API v1beta and Google Analytics Admin API v1beta discovery documents",
  document: await mergeSpecs([
    { url: DATA, pathPrefix: DATA_PATH },
    { url: ADMIN, pathPrefix: "" },
  ]),
  shareDefs: true,
  refuse: ({ method, path }) => {
    if (path.startsWith(DATA_PATH))
      return path.endsWith("/audienceExports") && method === "POST"
        ? "It starts an export of a property's audience, which is not a read"
        : undefined;
    return method === "GET"
      ? undefined
      : "The connection only reads: it does not ask for the scope that changes a property";
  },
  group: ({ path, tags }) =>
    path.startsWith(DATA_PATH) ? "reports" : (tags[0] ?? "other").slice(0, 40),
});
