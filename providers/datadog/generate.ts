// Writes the operations of providers/datadog from the OpenAPI documents that Datadog publishes for
// its API, version 1 and version 2, put together as one.
//
//   bun providers/datadog/generate.ts && bunx biome check --write providers/datadog
//
// Only the parts a team runs its monitoring through are written: monitors, dashboards, metrics,
// logs, events, downtimes, SLOs, synthetics, incidents, on-call, teams, users, services and the
// like. The rest of the 2,000 operations (the integrations, security products, cost and usage
// reports, key management) are left out, with the reason in generated/skipped.ts; what takes or
// gives a credential is found by generate-app.ts.
import { fetchSpec, generateApp } from "../generate-app";

const BASE =
  "https://raw.githubusercontent.com/DataDog/datadog-api-client-go/master/.generator/schemas";

type Node = Record<string, unknown>;

const KEEP = new Set([
  // version 1
  "Dashboards",
  "Dashboard Lists",
  "Metrics",
  "Downtimes",
  "Events",
  "Hosts",
  "Logs",
  "Logs Indexes",
  "Logs Pipelines",
  "Monitors",
  "Notebooks",
  "Service Level Objectives",
  "Service Level Objective Corrections",
  "Synthetics",
  "Tags",
  "Service Checks",
  // version 2
  "Incidents",
  "Logs Archives",
  "Logs Metrics",
  "Spans",
  "Spans Metrics",
  "APM Retention Filters",
  "Teams",
  "Users",
  "Roles",
  "Software Catalog",
  "Service Definition",
  "Case Management",
  "Case Management Type",
  "Case Management Attribute",
  "Status Pages",
  "On-Call",
  "On-Call Paging",
  "Error Tracking",
  "RUM",
  "Scorecards",
  "Audit",
  "Powerpack",
  "Reference Tables",
  "Restriction Policies",
  "Sensitive Data Scanner",
  "Service Accounts",
  "Processes",
  "Containers",
  "Annotations",
  "Change Management",
  "Deployment Gates",
  "Observability Pipelines",
  "Workflow Automation",
  "Downtimes",
]);

/** A document's component names put under a prefix, so two documents can share one. */
function prefixed(document: Node, prefix: string): Node {
  const rewrite = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(rewrite);
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        key === "$ref" && typeof inner === "string"
          ? inner.replace(
              /^#\/components\/(\w+)\//,
              `#/components/$1/${prefix}`,
            )
          : rewrite(inner),
      ]),
    );
  };
  const out = rewrite(document) as Node;
  const components = out.components as Record<string, Node>;
  for (const kind of Object.keys(components))
    components[kind] = Object.fromEntries(
      Object.entries(components[kind] as Node).map(([name, value]) => [
        `${prefix}${name}`,
        value,
      ]),
    );
  // The operations of version 1 are told apart by name.
  for (const item of Object.values(out.paths as Record<string, Node>))
    for (const operation of Object.values(item))
      if (typeof (operation as Node).operationId === "string")
        (operation as Node).operationId =
          `v1${(operation as Node).operationId}`;
  return out;
}

const one = prefixed(await fetchSpec(`${BASE}/v1/openapi.yaml`), "V1");
const two = await fetchSpec(`${BASE}/v2/openapi.yaml`);
const document: Node = {
  ...two,
  paths: { ...(one.paths as Node), ...(two.paths as Node) },
  components: Object.fromEntries(
    [
      "schemas",
      "parameters",
      "responses",
      "requestBodies",
      "headers",
      "examples",
    ].map((kind) => [
      kind,
      {
        ...((one.components as Record<string, Node>)[kind] ?? {}),
        ...((two.components as Record<string, Node>)[kind] ?? {}),
      },
    ]),
  ),
};

const DASHBOARD = {
  title: "Example",
  layout_type: "ordered",
  widgets: [{ definition: { type: "note", content: "Example" } }],
};

await generateApp({
  examples: {
    "v1-create-dashboard": { body: DASHBOARD },
    "v1-update-dashboard": { dashboard_id: "abc-def-ghi", body: DASHBOARD },
  },
  provider: "datadog",
  source: "Datadog API client schemas v1 and v2",
  document,
  refuse: ({ tags }) =>
    tags[0] !== undefined && KEEP.has(tags[0])
      ? undefined
      : "It is not about running a team's monitoring",
});
