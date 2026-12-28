// Writes the operations of providers/atlassian from the OpenAPI documents that Atlassian publishes
// for the Jira Cloud platform REST API (version 3) and for the Confluence Cloud REST API (version
// 2), put together as one: both are reached through `api.atlassian.com`, with one authorization.
//
//   bun providers/atlassian/generate.ts && bunx biome check --write providers/atlassian
//
// A site is reached by its cloud id: `ex/jira/{cloudId}` and `ex/confluence/{cloudId}`, where the cloud
// id is the site's, which `list-accessible-sites` lists for the token. The cloud id is an input of
// every operation, in the path. The operations of Confluence have `confluence-` in front of their names.
//
// What is left out is written in generated/skipped.ts with the reason; what takes or gives a
// credential (webhooks' secrets, the admin key, the properties of apps) is found by generate-app.ts.
import { fetchSpec, generateApp } from "../generate-app";

type Node = Record<string, unknown>;

const SPECS = [
  {
    product: "jira",
    url: "https://developer.atlassian.com/cloud/jira/platform/swagger-v3.v3.json",
    base: "/ex/jira/{cloudId}",
  },
  {
    product: "confluence",
    url: "https://dac-static.atlassian.com/cloud/confluence/openapi-v2.v3.json",
    base: "/ex/confluence/{cloudId}/wiki/api/v2",
  },
];

const SITE = {
  name: "cloudId",
  in: "path",
  required: true,
  description:
    "The id of the Atlassian site, from list-accessible-sites (the id of the site whose url is the team's).",
  schema: { type: "string" },
};

const merged: Node = {
  openapi: "3.0.3",
  info: { title: "Atlassian Cloud", version: "1" },
  servers: [{ url: "https://api.atlassian.com" }],
  paths: {},
  components: {},
};

for (const { product, url, base } of SPECS) {
  const prefix = `${product}_`;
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
  for (const [path, item] of Object.entries(
    document.paths as Record<string, Node>,
  )) {
    const moved: Node = { ...item };
    for (const method of ["get", "post", "put", "patch", "delete"]) {
      const operation = moved[method] as { parameters?: unknown[] } | undefined;
      if (operation !== undefined)
        moved[method] = {
          ...operation,
          parameters: [SITE, ...(operation.parameters ?? [])],
        };
    }
    (merged.paths as Node)[`${base}${path}`] = moved;
  }
  const components = merged.components as Record<string, Node>;
  for (const [kind, group] of Object.entries(
    (document.components ?? {}) as Node,
  )) {
    components[kind] = components[kind] ?? {};
    for (const [name, value] of Object.entries(group as Node))
      (components[kind] as Node)[`${prefix}${name}`] = value;
  }
}

(merged.paths as Node)["/oauth/token/accessible-resources"] = {
  get: {
    operationId: "list-accessible-sites",
    summary: "List the Atlassian sites the token reaches",
    description:
      "Lists the Atlassian cloud sites (Jira and Confluence) that the connection's authorization reaches, each with its id, name and url. The id is the cloudId of every other operation.",
    tags: ["Sites"],
    responses: {
      "200": {
        description: "The sites",
        content: {
          "application/json": {
            schema: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                  url: { type: "string" },
                  scopes: { type: "array", items: { type: "string" } },
                },
              },
            },
          },
        },
      },
    },
  },
};

await generateApp({
  provider: "atlassian",
  source: "Jira Cloud platform swagger-v3, Confluence Cloud openapi-v2",
  document: merged,
  keep: ({ path }) => path === "/oauth/token/accessible-resources",
  // Confluence's names are put under its own, since the two products name alike.
  rename: ({ name, path }) =>
    path.startsWith("/ex/confluence/") ? `confluence-${name}` : undefined,
  refuse: ({ path }) =>
    /\/rest\/api\/3\/(user\/email|webhook|app\/|dynamic-modules|properties\/|issue\/.*\/properties)/.test(
      path,
    ) || /\/(user\/email|webhook)/.test(path)
      ? "It is about email addresses, webhooks, or the properties of an app"
      : /\/admin-key$/.test(path)
        ? "The admin key is a credential that gives elevated access"
        : undefined,
  group: ({ path, tags }) =>
    `${path.startsWith("/ex/confluence/") ? "Confluence: " : path.startsWith("/ex/jira/") ? "Jira: " : ""}${(tags[0] ?? "Other").replace(/&/g, "and")}`.slice(
      0,
      40,
    ),
});
