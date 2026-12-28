// Writes the operations of providers/pipedrive from the OpenAPI documents that Pipedrive publishes
// for its API, version 1 and version 2, put together as one: version 2 has deals, persons,
// organizations, activities, products and pipelines, and version 1 has the rest. The operations of
// version 2 have `v2-` in front of their names.
//
//   bun providers/pipedrive/generate.ts && bunx biome check --write providers/pipedrive
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (API tokens, OAuth tokens, webhooks' basic auth) is found by generate-app.ts.
import { fetchSpec, generateApp } from "../generate-app";

type Node = Record<string, unknown>;

const SPECS = [
  {
    prefix: "V1_",
    base: "/v1",
    url: "https://developers.pipedrive.com/docs/api/v1/openapi.yaml",
  },
  {
    prefix: "V2_",
    base: "/api/v2",
    url: "https://developers.pipedrive.com/docs/api/v1/openapi-v2.yaml",
  },
];

const merged: Node = {
  openapi: "3.0.3",
  info: { title: "Pipedrive", version: "1" },
  servers: [{ url: "https://api.pipedrive.com" }],
  paths: {},
  components: {},
};

for (const { prefix, base, url } of SPECS) {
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
  const document = rewrite(await fetchSpec(url)) as Node;
  for (const [path, item] of Object.entries(document.paths as Node))
    (merged.paths as Node)[`${base}${path}`] = item;
  const components = merged.components as Record<string, Node>;
  for (const [kind, group] of Object.entries(
    (document.components ?? {}) as Node,
  )) {
    components[kind] = components[kind] ?? {};
    for (const [name, value] of Object.entries(group as Node))
      (components[kind] as Node)[`${prefix}${name}`] = value;
  }
}

await generateApp({
  provider: "pipedrive",
  source: "Pipedrive API v1 and v2 openapi",
  document: merged,
  dropParameters: ["api_token"],
  rename: ({ name, path }) =>
    path.startsWith("/api/v2/") ? `v2-${name}` : undefined,
});
