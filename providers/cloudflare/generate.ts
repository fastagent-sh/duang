// Writes the operations of providers/cloudflare from the OpenAPI document that Cloudflare
// publishes for its API.
//
//   bun providers/cloudflare/generate.ts && bunx biome check --write providers/cloudflare
//
// The document is `cloudflare/api-schemas` (openapi.json): the same reading of it as a team's own
// import, so what is written, in generated/, is each operation as data, which `provider.ts` turns
// into operations. It has some 3,800 operations; those kept are what a team runs its sites and
// developer platform with: zones and their DNS, cache, rules, firewall, certificates, load
// balancing, Workers, Pages, R2, D1, KV, Queues, Vectorize, Hyperdrive, Workflows,
// AI Gateway, tunnels, notifications, and the account's members and audit logs.
//
// Left out, and written in generated/skipped.ts with the reason:
// - what takes or gives a credential, since a call's request and response are stored: a request
//   body that has a secret, a password, a private key or a token in it (found in the document's
//   schema), a Worker's secrets, a tunnel's token and management token, R2's temporary credentials, deploy hooks;
// - email routing and sending, for now: their paths say "email" so often that a search for a
//   person's email finds them before `people.email.find`;
// - what is not about a team's zones and developer platform: Zero Trust, Radar, Magic network
//   products, Email Security, Brand Protection, threat intelligence, Stream, Images, the registrar
//   and logpush (whose destinations carry credentials).
import { fetchJson, generate } from "../generate-openapi";

const SOURCE = "cloudflare/api-schemas openapi.json";
const URL =
  "https://raw.githubusercontent.com/cloudflare/api-schemas/main/openapi.json";

const ZONE = "023e105f4ecef8ad9ca31a8372d0c353";
const ACCOUNT = "01a7362d577a6c3019a474fd6f485823";
const ID = "372e67954025e0ba6aaa6d586b9e0b59";
const POOL = "17b5962d775c646f3f9725cbc7a53df4";
const A_RECORD = {
  type: "A",
  name: "app.example.com",
  content: "198.51.100.4",
  ttl: 1,
  proxied: true,
};
const IP_RULE = {
  mode: "block",
  configuration: { target: "ip", value: "198.51.100.4" },
  notes: "Block a bad address",
};
const BLOCK_RULE = {
  action: "block",
  expression: "(ip.src eq 198.51.100.4)",
  description: "Block a bad address",
};

/**
 * An input to give as the example of an operation whose document says too little to make one: a
 * body that is one of many shapes (a DNS record by its type, a rule by its action).
 */
const EXAMPLES: Record<string, Record<string, unknown>> = {
  "dns-records-for-a-zone-create-dns-record": { zone_id: ZONE, body: A_RECORD },
  "dns-records-for-a-zone-update-dns-record": {
    zone_id: ZONE,
    dns_record_id: ID,
    body: A_RECORD,
  },
  "dns-records-for-a-zone-patch-dns-record": {
    zone_id: ZONE,
    dns_record_id: ID,
    body: { content: "198.51.100.5" },
  },
  "page-rules-create-a-page-rule": {
    zone_id: ZONE,
    body: {
      targets: [
        {
          target: "url",
          constraint: { operator: "matches", value: "example.com/old/*" },
        },
      ],
      actions: [
        {
          id: "forwarding_url",
          value: { url: "https://example.com/new/$1", status_code: 301 },
        },
      ],
      status: "active",
    },
  },
  "ip-access-rules-for-a-zone-create-an-ip-access-rule": {
    zone_id: ZONE,
    body: IP_RULE,
  },
  "ip-access-rules-for-an-account-create-an-ip-access-rule": {
    account_id: ACCOUNT,
    body: IP_RULE,
  },
  "ip-access-rules-for-an-account-update-an-ip-access-rule": {
    account_id: ACCOUNT,
    rule_id: ID,
    body: IP_RULE,
  },
  "user-agent-blocking-rules-update-a-user-agent-blocking-rule": {
    zone_id: ZONE,
    ua_rule_id: ID,
    body: {
      mode: "block",
      configuration: { target: "ua", value: "BadBot/1.0" },
    },
  },
  "account-load-balancers-create-account-load-balancer": {
    account_id: ACCOUNT,
    body: {
      name: "www.example.com",
      default_pools: [POOL],
      fallback_pool: POOL,
    },
  },
  "account-load-balancers-update-account-load-balancer": {
    account_id: ACCOUNT,
    load_balancer_id: ID,
    body: {
      name: "www.example.com",
      default_pools: [POOL],
      fallback_pool: POOL,
    },
  },
  "lists-create-list-items": {
    account_id: ACCOUNT,
    list_id: ID,
    body: [{ ip: "198.51.100.4", comment: "A bad address" }],
  },
  "lists-update-all-list-items": {
    account_id: ACCOUNT,
    list_id: ID,
    body: [{ ip: "198.51.100.4", comment: "A bad address" }],
  },
  "create-account-ruleset": {
    account_id: ACCOUNT,
    body: {
      name: "Custom firewall rules",
      kind: "root",
      phase: "http_request_firewall_custom",
      rules: [BLOCK_RULE],
    },
  },
  "create-account-ruleset-rule": {
    account_id: ACCOUNT,
    ruleset_id: ID,
    body: BLOCK_RULE,
  },
  "update-account-ruleset-rule": {
    account_id: ACCOUNT,
    ruleset_id: ID,
    rule_id: ID,
    body: BLOCK_RULE,
  },
  "vectorize-create-vectorize-index": {
    account_id: ACCOUNT,
    body: { name: "docs", config: { dimensions: 768, metric: "cosine" } },
  },
  "dns-firewall-create-dns-firewall-cluster": {
    account_id: ACCOUNT,
    body: { name: "My DNS Firewall", upstream_ips: ["198.51.100.4"] },
  },
  "dns-views-for-an-account-create-internal-dns-views": {
    account_id: ACCOUNT,
    body: { name: "internal", zones: [ZONE] },
  },
};

const ZONE_NOT_HERE =
  /^\/zones\/\{zone_id\}\/(access|web3|ct\/|fraud_detection|csam|ohttp|precursor|dcv_delegation|images|custom_pages\/assets|logpush|logs|certificate_authorities|acm\/custom_trust_store|hostnames|environments|entitlements|security-center|content-upload|monetization|pay-per-use|pay-per-crawl|ai-audit|api_gateway\/expression-template|settings\/(nel|ohttp|google-tag-gateway|csam)|keyless_certificates|custom_certificates|custom_csrs)/;
const ACCOUNT_HERE =
  /^\/accounts\/\{account_id\}\/(workers|pages|r2|r2-catalog|d1|queues|storage|hyperdrive|vectorize|workflows|dns_settings|dns_records|dns_firewall|load_balancers|healthchecks|rulesets|rules|ai-gateway|ai|cfd_tunnel|rum|audit_logs|members|alerting|secondary_dns|custom_ns|firewall|builds|triggers|event_subscriptions|event_notifications|billing\/usage|observability|argo|tags|dns_analytics|logs\/explorer|analytics)(\/|$)/;
const WORKER_SECRETS = /\/(secrets|secrets_store|deploy_hooks)(\/|$)/;

/** Reads of the schema that a request's body is described by, without following a cycle. */
function schemaText(
  schema: unknown,
  root: Record<string, unknown>,
  seen: Set<string>,
  depth: number,
): string[] {
  if (typeof schema !== "object" || schema === null || depth > 6) return [];
  const node = schema as Record<string, unknown>;
  if (typeof node.$ref === "string") {
    // A cycle is cut at the reference that closes it; a reference met again in another branch is
    // read again.
    if (seen.has(node.$ref)) return [];
    const nextSeen = new Set([...seen, node.$ref]);
    let target: unknown = root;
    for (const part of node.$ref.replace(/^#\//, "").split("/"))
      target = (target as Record<string, unknown> | undefined)?.[part];
    return schemaText(target, root, nextSeen, depth + 1);
  }
  const found: string[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === "properties" && typeof value === "object" && value !== null) {
      for (const [name, property] of Object.entries(value)) {
        found.push(name);
        found.push(...schemaText(property, root, seen, depth + 1));
      }
    } else if (key === "enum" && Array.isArray(value)) {
      for (const one of value) if (typeof one === "string") found.push(one);
    } else if (typeof value === "object" && value !== null) {
      for (const part of Array.isArray(value) ? value : [value])
        found.push(...schemaText(part, root, seen, depth + 1));
    }
  }
  return found;
}

const CREDENTIAL =
  /secret|password|passphrase|private_key|privatekey|api_key|apikey|access_key|auth_key|credential|bearer|(^|_)token$/i;

const CREDENTIAL_TAG = "credential";

// A description that says `${num}` is read by the linter as a template that was meant to be one,
// in the file that is written; the braces alone say the same.
const document = JSON.parse(
  JSON.stringify(await fetchJson(URL)).replaceAll("${", "{"),
) as Record<string, unknown>;

generate({
  provider: "cloudflare",
  source: SOURCE,
  examples: EXAMPLES,
  // POST operations that only read: queries over logs, metrics and vectors, and previews.
  read: [
    "workers-ai-ai-gateway-web-search",
    "sql-api-query-post-account-scoped",
    "vectorize-deprecated-query-vector",
    "vectorize-query-vector",
    "shared.query.post",
    "telemetry.keys.list",
    "telemetry.query",
    "telemetry.values.list",
    "analyze-certificate-analyze-certificate",
    "account-load-balancer-pools-preview-pool",
    "account-load-balancer-monitors-preview-monitor",
    "waiting-room-create-a-custom-waiting-room-page-preview",
  ],
  document,
  // What a request's body asks for is read from the schema, and an operation that takes a
  // credential is marked, since `place` sees only the tags.
  prepare: (operation) => {
    const body = (
      (operation.requestBody as Record<string, unknown> | undefined)?.content as
        | Record<string, { schema?: unknown }>
        | undefined
    )?.["application/json"]?.schema;
    if (body === undefined) return;
    const words = schemaText(body, document, new Set(), 0);
    if (words.some((word) => CREDENTIAL.test(word) || word === "secret_text"))
      operation.tags = [CREDENTIAL_TAG];
  },
  place: (found) => {
    const path = found.path;
    if (found.deprecated)
      return { skip: "Cloudflare says it is on its way out" };
    if (found.tags[0] === CREDENTIAL_TAG)
      return { skip: "Its request takes a credential" };
    const here =
      path === "/zones" ||
      path === "/accounts" ||
      path === "/accounts/{account_id}" ||
      (path.startsWith("/zones/{zone_id}/") && !ZONE_NOT_HERE.test(path)) ||
      ACCOUNT_HERE.test(path);
    if (!here)
      return { skip: "It is not about a team's zones and developer platform" };
    // Email routing and sending are left out for now: their paths say "email" so often that a
    // search for a person's email finds them before `people.email.find`.
    if (/\/email(\/|$)/.test(path))
      return {
        skip: "A search for a person's email would find it before people.email.find",
      };
    // A search for a rate (an interest rate, an exchange rate) finds the rate plans and the rate
    // limiting analytics of a zone before what it was after.
    if (/rate_plans|rate_limit_analytics/.test(path))
      return {
        skip: "A search for a rate of something else would find it first",
      };
    if (WORKER_SECRETS.test(path))
      return {
        skip: "It sets or lists secrets, or makes a hook that is a credential",
      };
    if (/\/(token|management|temp-access-credentials)$/.test(path))
      return { skip: "It gives a credential" };
    const tag = found.tags[0] ?? "Other";
    return tag.slice(0, 40);
  },
});
