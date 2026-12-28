// Writes the operations of providers/vercel from the OpenAPI document that Vercel publishes for
// its REST API.
//
//   bun providers/vercel/generate.ts && bunx biome check --write providers/vercel
//
// The document is `openapi.vercel.sh`: the same reading of it as a team's own import, so what is
// written, in generated/, is each operation as data, which `provider.ts` turns into operations.
// Vercel files each operation under a tag, which is the group here.
//
// Left out, and written in generated/skipped.ts with the reason:
// - what takes or gives a credential, since a call's request and response are stored: the values
//   of environment variables (read and set), tokens (account, Edge Config, project), SDK keys,
//   AI Gateway provider keys, bypass secrets, certificates' private keys, log drains and webhooks that are made
//   with a secret or headers, KMS, and the Connect token exchange;
// - what is not about a team's projects and deployments, or that is not sent as JSON: Sandboxes
//   (they run code), the container registry, remote cache artifacts, blob stores, Marketplace
//   and integration provider endpoints, and the checks that are on their way out;
// - what spends money or cannot be undone for the account itself: buying a domain, buying
//   credits, and deleting the token's own user.
import { fetchJson, generate } from "../generate-openapi";

const SOURCE = "openapi.vercel.sh";
const URL = "https://openapi.vercel.sh/";

const PROJECT = "prj_2WjyKQmM8ZnGcJsPWMrHRHrE";
const DEPLOYMENT = "dpl_2qn7PZrx89yxY34vEZPD31Y9XVj6";

/**
 * An input to give as the example of an operation whose document says too little to make one: a
 * body that is one of many shapes, a path parameter that is a name or an ID.
 */
const EXAMPLES: Record<string, Record<string, unknown>> = {
  "create-deployment": {
    body: {
      name: "my-app",
      project: "my-app",
      target: "production",
      gitSource: { type: "github", repoId: 123456789, ref: "main" },
    },
  },
  "request-promote": { projectId: PROJECT, deploymentId: DEPLOYMENT },
  "request-rollback": { projectId: PROJECT, deploymentId: DEPLOYMENT },
  "create-record": {
    domain: "example.com",
    body: { type: "A", name: "app", value: "192.0.2.42", ttl: 60 },
  },
  "patch-domain": {
    domain: "example.com",
    body: { op: "update", zone: true },
  },
  "patch-edge-config-schema": {
    edgeConfigId: "ecfg_cljvbn1vo0000ppnd2lbfhw7v",
    body: { definition: { type: "object" } },
  },
  "add-project-member": {
    idOrName: "my-app",
    body: { email: "dev@example.com", role: "PROJECT_DEVELOPER" },
  },
  "update-attack-challenge-mode": {
    body: { projectId: PROJECT, attackModeEnabled: true },
  },
  "update-firewall-config": {
    projectId: PROJECT,
    body: {
      action: "rules.insert",
      id: null,
      value: {
        name: "Block a bad address",
        active: true,
        conditionGroup: [
          {
            conditions: [
              { type: "ip_address", op: "eq", value: "198.51.100.4" },
            ],
          },
        ],
        action: { mitigate: { action: "deny" } },
      },
    },
  },
};

/** Tags whose operations are not about a team's projects and deployments, with why. */
const NOT_HERE: Record<string, string> = {
  sandboxes:
    "It runs code in a sandbox, which is not about a team's deployments",
  vcr: "It is the container registry's API, which is not JSON",
  artifacts: "It is the remote cache's API, whose bodies are binary",
  marketplace:
    "It is for the integrations that provide a product, not for a team",
  "domains-registrar": "It buys and transfers domains, which costs money",
  kms: "It makes and uses signing keys",
  connect:
    "A connector holds the credentials of the service it connects, which an update sets in plaintext",
  storage: "It makes a blob store, which gives a read-write token",
  authentication: "It makes, lists or exchanges tokens",
  logDrains: "A log drain is made with headers that can hold a credential",
  drains: "A drain is made with headers that can hold a credential",
  checks: "Vercel says it is on its way out",
};

/** The reason an operation is left out for what it takes or gives, or undefined. */
function refused(method: string, path: string): string | undefined {
  if (/byok-credentials/.test(path)) return "It takes a provider's key";
  if (path === "/api-keys" && method === "POST") return "It makes an API key";
  if (/\/(sdk-keys)(\/|$)/.test(path)) return "It makes or lists SDK keys";
  if (/\/projects\/\{idOrName\}\/token$/.test(path))
    return "It makes a project's OIDC token";
  if (/\/global-config\/\{edgeConfigId\}\/tokens?(\/|$)/.test(path))
    return "It makes, lists or deletes an Edge Config read token";
  if (/\/connect\/(token|authorize)\//.test(path))
    return "It exchanges a token for a connector";
  if (/\/integrations\/sso\/token$/.test(path)) return "It exchanges a token";
  if (method === "POST" && /^\/v1\/webhooks$/.test(path))
    return "Its answer holds the webhook's secret";
  if (/^\/v8\/certs/.test(path) && (method === "PUT" || method === "POST"))
    return "It takes a certificate's private key";
  // A variable's value is read, or set, in the same request that names it. Removing one, and
  // unlinking a shared one from a project, carry no value.
  if (
    /\/env(\/|$)/.test(path) &&
    method !== "DELETE" &&
    !/\/unlink\//.test(path)
  )
    return "It reads or sets an environment variable's value";
  if (/\/protection-bypass$/.test(path))
    return "It makes or revokes a bypass secret";
  if (
    /\/integrations\/\{integrationConfigurationId\}\/resources\/\{resourceId\}\/actions\//.test(
      path,
    )
  )
    return "It reports secrets for an integration's resource";
  if (method === "DELETE" && path === "/v1/user")
    return "It deletes the account of the token's owner";
  if (method === "POST" && path === "/v1/billing/buy") return "It spends money";
  if (/\/storage\/stores\/integration\/direct$/.test(path))
    return "It makes a store with its credentials";
  return undefined;
}

const document = JSON.parse(
  JSON.stringify(await fetchJson(URL)).replaceAll("${", "{"),
) as Record<string, unknown>;

/**
 * Fields a request may carry that are a credential: a deployment's password, the values of a new
 * project's environment variables, the token that gives Vercel access to a Git repository, the
 * secret a project transfer calls back with, the authorization code of a domain transfer. They
 * are taken out of what a request may say, in the operations that otherwise do what a team
 * needs.
 */
const CREDENTIAL_FIELDS = new Set([
  "environmentVariables",
  "passwordProtection",
  "gitAccessToken",
  "callbackSecret",
  "authCode",
  "token",
]);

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
  for (const value of Object.values(node))
    for (const part of Array.isArray(value) ? value : [value])
      strip(part, seen);
}

generate({
  provider: "vercel",
  source: SOURCE,
  examples: EXAMPLES,
  // A description that says `${VERCEL_TOKEN}` is read by the linter as a template that was meant
  // to be one, in the file that is written; the braces alone say the same.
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
    const tag = found.tags[0] ?? "Other";
    const why = NOT_HERE[tag];
    if (why !== undefined) return { skip: why };
    if (found.deprecated) return { skip: "Vercel says it is on its way out" };
    const reason = refused(found.method, found.path);
    if (reason !== undefined) return { skip: reason };
    return tag.slice(0, 40);
  },
});
