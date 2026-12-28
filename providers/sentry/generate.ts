// Writes the operations of providers/sentry from the OpenAPI document that Sentry publishes for
// its API.
//
//   bun providers/sentry/generate.ts && bunx biome check --write providers/sentry
//
// The document is `getsentry/sentry-api-schema` (openapi-derefed.json): the same reading of it as a
// team's own import, so what is written, in generated/, is each operation as data, which
// `provider.ts` turns into operations. Sentry files each operation under a tag, which is the group
// here.
//
// Left out, and written in generated/skipped.ts with the reason:
// - what takes or gives a credential, since a call's request and response are stored: auth tokens,
//   the keys of a project (a DSN holds a secret), service hooks (which have a secret), the
//   secrets of an integration that a team builds, and the data forwarders (they hold the keys of
//   the services they send to);
// - what Sentry says is on its way out.
import { fetchJson, generate } from "../generate-openapi";
import { summaries } from "./summaries";

const SOURCE = "getsentry/sentry-api-schema openapi-derefed.json";
const URL =
  "https://raw.githubusercontent.com/getsentry/sentry-api-schema/main/openapi-derefed.json";

/**
 * An input to give as the example of an operation whose document says too little to make one: a
 * body that is one of many shapes.
 */
const MONITOR = {
  project: "my-project",
  name: "Nightly export",
  config: { schedule_type: "crontab", schedule: "0 0 * * *" },
};

const EXAMPLES: Record<string, Record<string, unknown>> = {
  "create-organization-monitor": {
    organization_id_or_slug: "my-org",
    body: MONITOR,
  },
  "update-organization-monitor": {
    organization_id_or_slug: "my-org",
    monitor_id_or_slug: "nightly-export",
    body: MONITOR,
  },
  "update-project-monitor": {
    organization_id_or_slug: "my-org",
    project_id_or_slug: "my-project",
    monitor_id_or_slug: "nightly-export",
    body: MONITOR,
  },
  "create-organization-project-detector": {
    organization_id_or_slug: "my-org",
    project_id_or_slug: "my-project",
    body: { name: "Nightly export fails", type: "monitor_check_in_failure" },
  },
  "update-organization-scim-v2-user": {
    organization_id_or_slug: "my-org",
    member_id: "123",
    body: { Operations: [{ op: "replace", value: { active: false } }] },
  },
};

/**
 * Fields a request may carry that are a credential: the headers an uptime check sends (which can
 * hold an `Authorization`), and the token a project's security headers are checked against. They
 * are taken out of what a request may say, in the operations that otherwise do what a team needs.
 */
const CREDENTIAL_FIELDS = new Set(["headers", "securityToken"]);

const document = JSON.parse(
  JSON.stringify(await fetchJson(URL)).replaceAll("${", "{"),
) as Record<string, unknown>;

/** Takes `CREDENTIAL_FIELDS` out of a schema. */
function strip(schema: unknown, seen: Set<unknown>): void {
  if (typeof schema !== "object" || schema === null || seen.has(schema)) return;
  seen.add(schema);
  const node = schema as Record<string, unknown>;
  const properties = node.properties;
  if (typeof properties === "object" && properties !== null)
    for (const name of CREDENTIAL_FIELDS)
      delete (properties as Record<string, unknown>)[name];
  if (Array.isArray(node.required))
    node.required = node.required.filter(
      (name) => !CREDENTIAL_FIELDS.has(name as string),
    );
  for (const value of Object.values(node))
    for (const part of Array.isArray(value) ? value : [value])
      strip(part, seen);
}

/** The reason an operation is left out for what it takes or gives, or undefined. */
function refused(method: string, path: string): string | undefined {
  if (
    /\/symbol-sources\/$/.test(path) &&
    (method === "POST" || method === "PUT")
  )
    return "A symbol source takes the credentials of the server it reads from";
  if (/\/org-auth-tokens(\/|$)/.test(path))
    return "It makes or lists an organization's auth tokens";
  if (/\/(project-keys|keys)(\/|$)/.test(path))
    return "It gives a project's keys, whose DSN holds a secret";
  if (/\/dsn-lookup\/$/.test(path))
    return "It resolves a DSN, which holds a secret";
  if (/\/hooks(\/|$)/.test(path))
    return "It makes or lists service hooks, which have a secret";
  if (
    /\/(sentry-apps|sentry-app-installations|sentry-app-components)(\/|$)/.test(
      path,
    )
  )
    return "It is for the integration a team builds, whose client secret it gives or sets";
  if (/\/forwarding(\/|$)/.test(path))
    return "A data forwarder holds the keys of the service it sends to";
  return undefined;
}

generate({
  provider: "sentry",
  summaries,
  source: SOURCE,
  // The document's server is `https://{region}.sentry.io/api/0`.
  prefix: "/api/0",
  examples: EXAMPLES,
  document,
  prepare: (operation) => {
    const body = (
      (operation.requestBody as Record<string, unknown> | undefined)?.content as
        | Record<string, { schema?: unknown }>
        | undefined
    )?.["application/json"]?.schema;
    strip(body, new Set());
  },
  place: (found) => {
    if (found.deprecated) return { skip: "Sentry says it is on its way out" };
    const reason = refused(found.method, found.path);
    if (reason !== undefined) return { skip: reason };
    return (found.tags[0] ?? "Other").slice(0, 40);
  },
});
