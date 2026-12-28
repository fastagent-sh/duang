// Writes the operations of providers/supabase from the OpenAPI document that Supabase publishes
// for its Management API.
//
//   bun providers/supabase/generate.ts && bunx biome check --write providers/supabase
//
// The document is `api.supabase.com/api/v1-json`: the same reading of it as a team's own import,
// so what is written, in generated/, is each operation as data, which `provider.ts` turns into
// operations. Supabase files each operation under a tag, which is the group here.
//
// Left out, and written in generated/skipped.ts with the reason:
// - what takes or gives a credential, since a call's request and response are stored: API keys,
//   a database's password and its temporary login roles, signing keys, the secrets of Auth's
//   configuration, project secrets' values, the OAuth token exchange, claim tokens, and what
//   creates a project (which takes the database password) or reads a branch (whose answer holds
//   it);
// - what changes what the account is billed.
import { fetchJson, generate } from "../generate-openapi";

const SOURCE = "api.supabase.com api/v1-json";
const URL = "https://api.supabase.com/api/v1-json";

// POST operations that only read: a query that cannot write, and checks and previews.
const READS = [
  "v1-read-only-query",
  "v1-list-all-network-bans",
  "v1-list-all-network-bans-enriched",
  "v1-review-network-restrictions",
  "v1-check-vanity-subdomain-availability",
];

const document = (await fetchJson(URL)) as Record<string, unknown>;

/**
 * Fields a request may carry that are a credential: the secrets a new branch is made with. They are
 * taken out of what a request may say, in the operations that otherwise do what a team needs.
 */
const CREDENTIAL_FIELDS = new Set(["secrets"]);

/** Takes `CREDENTIAL_FIELDS` out of a schema, and out of the schemas it refers to. */
function strip(schema: unknown, seen: Set<unknown>): void {
  if (typeof schema !== "object" || schema === null || seen.has(schema)) return;
  seen.add(schema);
  const node = schema as Record<string, unknown>;
  if (typeof node.$ref === "string") {
    let target: unknown = document;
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
  (document.paths ?? {}) as Record<string, Record<string, unknown>>,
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
  const here = path.replace(/^\/v1\/projects\/\{ref\}/, "");
  if (/^\/v1\/oauth\//.test(path))
    return "It is the OAuth exchange, which makes and revokes tokens";
  if (/\/claim-token$|\/project-claim\//.test(path))
    return "It makes or uses a claim token";
  if (here.startsWith("/api-keys") && method !== "DELETE")
    return "It makes, changes or lists API keys, which are credentials";
  if (here.startsWith("/pgsodium"))
    return "It gives or sets the root key of encryption";
  if (here === "/database/password") return "It sets the database's password";
  if (here === "/cli/login-role")
    return "It makes a temporary login role, and answers with its password";
  if (here.startsWith("/config/auth/signing-keys") && method === "POST")
    return "It makes a signing key";
  if (here === "/config/auth")
    return "Auth's configuration holds the secrets of its providers and its mail server";
  if (method === "POST" && here === "/secrets")
    return "It sets the value of a secret";
  if (method === "POST" && path === "/v1/projects")
    return "It takes the database's password";
  if (method === "GET" && /^\/v1\/branches\/\{branch_id_or_ref\}$/.test(path))
    return "Its answer holds the branch database's password and JWT secret";
  if (here === "/postgrest") return "Its answer holds the project's JWT secret";
  if (/\/database\/jit\/invite\/accept$/.test(path))
    return "Its answer holds a token";
  if (method === "PATCH" && here === "/billing/addons")
    return "It changes what the project is billed";
  return undefined;
}

generate({
  provider: "supabase",
  source: SOURCE,
  document,
  read: READS,
  place: (found) => {
    if (found.deprecated) return { skip: "Supabase says it is on its way out" };
    const reason = refused(found.method, found.path);
    if (reason !== undefined) return { skip: reason };
    return (found.tags[0] ?? "Other").slice(0, 40);
  },
});
