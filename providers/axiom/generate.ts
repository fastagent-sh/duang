// Writes the operations of providers/axiom from the OpenAPI documents that Axiom publishes for its
// management API (version 2, on api.axiom.co) and its regional edge query API (version 1, on
// {region}.edge.axiom.co).
//
//   bun providers/axiom/generate.ts && bunx biome check --write providers/axiom
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API tokens) is found by generate-app.ts.
import { generateApp, mergeSpecs } from "../generate-app";

await generateApp({
  provider: "axiom",
  source: "axiom.co/docs/openapi/v2.json, v1-edge-query.json",
  document: await mergeSpecs([
    { url: "https://axiom.co/docs/openapi/v2.json", pathPrefix: "/v2" },
    {
      url: "https://axiom.co/docs/openapi/v1-edge-query.json",
      pathPrefix: "/v1",
    },
  ]),
  prepareDocument: (document) => {
    // Axiom's edge query spec writes the APL path key with a literal `?format=tabular` suffix even
    // though `format` is already declared as a required query parameter. Strip the query suffix so
    // the operation path is `/v1/query/_apl`.
    const paths = document.paths as Record<string, unknown> | undefined;
    if (paths === undefined) return;
    document.paths = Object.fromEntries(
      Object.entries(paths).map(([path, item]) => [
        path.replace(/\?.*$/, ""),
        item,
      ]),
    );
  },
  refuse: ({ path }) =>
    path === "/v1/query/batch"
      ? "It answers with a server-sent event stream, not a JSON response"
      : undefined,
  // POST endpoints on the edge query API execute read-only APL/MPL queries or metric tag searches.
  read: ["query-apl", "query-metrics", "find-metrics"],
  examples: {
    "query-apl": {
      format: "tabular",
      body: { apl: "['logs'] | limit 10" },
    },
    "query-metrics": {
      body: {
        mpl: "`metrics`:`http.server.duration`",
        startTime: "now-1h",
        endTime: "now",
      },
    },
    "find-metrics": {
      dataset: "metrics",
      start: "2025-01-01T00:00:00Z",
      end: "2025-01-02T00:00:00Z",
      body: { value: "production" },
    },
  },
});
