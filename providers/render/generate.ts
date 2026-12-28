// Writes the operations of providers/render from the OpenAPI document that Render publishes for
// its API.
//
//   bun providers/render/generate.ts && bunx biome check --write providers/render
//
// The document is `api-docs.render.com`'s: the same reading of it as a team's own import, so what
// is written, in generated/, is each operation as data, which `provider.ts` turns into operations.
// Render files each operation under a tag, which is the group here.
//
// Left out, and written in generated/skipped.ts with the reason:
// - what takes or gives a credential, since a call's request and response are stored: the values
//   of environment variables and secret files (read and set; one is only removed), a database's
//   connection info and credentials, registry credentials, webhooks (they carry a secret) and the
//   log and metrics streams (they carry the token of the service they send to);
// - what is not about a team's services: Sandboxes, which run code, and Redis, which Render says
//   is on its way out in favor of Key Value.
import { fetchJson, generate } from "../generate-openapi";

const SOURCE = "api-docs.render.com openapi";
const URL = "https://api-docs.render.com/openapi/render-public-api-1.json";

const document = (await fetchJson(URL)) as Record<string, unknown>;

/**
 * Render's document refers to parts of its own paths (`#/paths/~1metrics~1cpu/parameters/2`), which
 * the import reads only under `components`. Each such reference is replaced by what it points to.
 */
function inline(node: unknown, open: readonly string[]): unknown {
  if (Array.isArray(node)) return node.map((part) => inline(part, open));
  if (typeof node !== "object" || node === null) return node;
  const record = node as Record<string, unknown>;
  const ref = record.$ref;
  if (typeof ref === "string" && ref.startsWith("#/paths/")) {
    if (open.includes(ref)) throw new Error(`${ref} refers to itself`);
    let target: unknown = document;
    for (const part of ref.slice(2).split("/"))
      target = (target as Record<string, unknown> | undefined)?.[
        part.replaceAll("~1", "/").replaceAll("~0", "~")
      ];
    if (target === undefined) throw new Error(`No ${ref}`);
    const { $ref: _, ...rest } = record;
    return {
      ...(inline(target, [...open, ref]) as object),
      ...(inline(rest, open) as object),
    };
  }
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, inline(value, open)]),
  );
}
const inlined = inline(document, []) as Record<string, unknown>;

/**
 * Fields a request may carry that are a credential, or hold one: the variables and secret files
 * a new service is made with, and the key of a Datadog account a database sends its metrics to.
 * They are taken out of what a request may say, in the operations that otherwise do what a team
 * needs.
 */
const CREDENTIAL_FIELDS = new Set([
  "envVars",
  "secretFiles",
  "datadogAPIKey",
  "datadogApiKey",
]);

/** Takes `CREDENTIAL_FIELDS` out of a schema, and out of the schemas it refers to. */
function strip(schema: unknown, seen: Set<unknown>): void {
  if (typeof schema !== "object" || schema === null || seen.has(schema)) return;
  seen.add(schema);
  const node = schema as Record<string, unknown>;
  if (typeof node.$ref === "string") {
    let target: unknown = inlined;
    for (const part of node.$ref.replace(/^#\//, "").split("/"))
      target = (target as Record<string, unknown> | undefined)?.[part];
    strip(target, seen);
    return;
  }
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

const stripped = new Set<unknown>();
for (const item of Object.values(
  (inlined.paths ?? {}) as Record<string, Record<string, unknown>>,
))
  for (const operation of Object.values(item))
    strip(
      (
        operation as {
          requestBody?: { content?: Record<string, { schema?: unknown }> };
        }
      ).requestBody?.content?.["application/json"]?.schema,
      stripped,
    );

/** The reason an operation is left out for what it takes or gives, or undefined. */
function refused(method: string, path: string): string | undefined {
  // A variable's value is read, or set, in the same request that names it. Removing one carries
  // no value.
  if (/\/(env-vars|secret-files)(\/|$)/.test(path) && method !== "DELETE")
    return "It reads or sets the value of an environment variable or a secret file";
  if (
    /^\/env-groups(\/\{[^}]+\})?$/.test(path) &&
    method !== "DELETE" &&
    method !== "PATCH"
  )
    return "An environment group's answer holds its variables' values";
  if (/\/connection-info$/.test(path))
    return "It gives a database's connection string, which holds its password";
  if (/\/postgres\/\{[^}]+\}\/credentials$/.test(path))
    return "It makes or lists a database user's password";
  if (
    /^\/registrycredentials/.test(path) &&
    (method === "POST" || method === "PATCH")
  )
    return "It takes a registry's password or token";
  if (/^\/webhooks(\/\{[^}]+\})?$/.test(path) && method !== "DELETE")
    return "A webhook's answer holds its secret";
  if (/^\/(logs\/streams|metrics-stream)\//.test(path) && method !== "DELETE")
    return "A stream carries the token of the service it sends to";
  if (/^\/logs\/subscribe$/.test(path))
    return "It is a stream, not a request and an answer";
  return undefined;
}

generate({
  provider: "render",
  source: SOURCE,
  document: inlined,
  place: (found) => {
    const tag = found.tags[0] ?? "Other";
    if (tag === "Sandboxes")
      return {
        skip: "It runs code in a sandbox, which is not about a team's services",
      };
    if (found.deprecated || tag === "Redis (Deprecated)")
      return { skip: "Render says it is on its way out" };
    const reason = refused(found.method, found.path);
    if (reason !== undefined) return { skip: reason };
    return tag.replace(/&/g, "and").slice(0, 40);
  },
});
