// Writes the operations of providers/neon from the OpenAPI document that Neon publishes for its
// API.
//
//   bun providers/neon/generate.ts && bunx biome check --write providers/neon
//
// The document is `neon.com/api_spec/release/v2.json`: the same reading of it as a team's own
// import, so what is written, in generated/, is each operation as data, which `provider.ts` turns
// into operations. Neon files each operation under a tag, which is the group here.
//
// Left out, and written in generated/skipped.ts with the reason:
// - what takes or gives a credential, since a call's request and response are stored: API keys,
//   a role's password (made, shown or reset), a database's connection string, the credentials of
//   storage and of Realtime, the secrets of Auth's providers and keys, and signed addresses; so
//   too creating a project or a branch, whose answer holds the connection string and the roles'
//   passwords;
// - what Neon says is on its way out.
import { fetchJson, generate } from "../generate-openapi";
import { summaries } from "./summaries";

const SOURCE = "neon.com api_spec v2";
const URL = "https://neon.com/api_spec/release/v2.json";

/** The reason an operation is left out for what it takes or gives, or undefined. */
function refused(method: string, path: string): string | undefined {
  const here = path
    .replace(/^\/projects\/\{project_id\}/, "")
    .replace(/\/branches\/\{branch_id\}/, "/B");
  if (method === "POST" && /\/api_keys$/.test(path))
    return "It makes an API key, and answers with it";
  if (/\/connection_uri$/.test(path))
    return "It gives a connection string, which holds a password";
  if (
    method === "POST" &&
    (path === "/projects" ||
      here === "/branches" ||
      here === "/branch_anonymized")
  )
    return "Its answer holds the connection string and the roles' passwords";
  if (/\/roles\/\{role_name\}\/(reveal_password|reset_password)$/.test(path))
    return "It shows or makes a role's password";
  if (method === "POST" && here === "/B/roles")
    return "It makes a role, and answers with its password";
  if (
    /\/credentials(\/|$)/.test(path) &&
    method !== "DELETE" &&
    method !== "GET"
  )
    return "It makes, shows or rotates a credential";
  if (/\/realtime\/(secret|rotate_secret)$/.test(path))
    return "It gives or rotates Realtime's secret";
  if (/\/presign$/.test(path))
    return "It makes a signed address, which is a credential";
  if (
    /\/auth\/(oauth_providers|oauth-provider\/clients|email_provider|email_server|plugins$)/.test(
      path,
    ) &&
    method !== "DELETE"
  )
    return "Auth's providers and clients carry their secrets and passwords";
  if (
    /\/auth\/oauth-provider\/clients\/\{client_id\}\/rotate_secret$/.test(path)
  )
    return "It rotates a client's secret";
  if (
    method === "POST" &&
    (path === "/projects/auth/create" ||
      path === "/projects/auth/keys" ||
      here === "/B/auth")
  )
    return "It makes the keys of Auth, and answers with them";
  return undefined;
}

generate({
  provider: "neon",
  summaries,
  source: SOURCE,
  document: await fetchJson(URL),
  place: (found) => {
    const tag = found.tags[0] ?? "Other";
    if (found.deprecated || tag === "Auth (legacy)")
      return { skip: "Neon says it is on its way out" };
    const reason = refused(found.method, found.path);
    if (reason !== undefined) return { skip: reason };
    return tag.slice(0, 40);
  },
});
