import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { type Generated, operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Cloudflare: a team's zones and developer platform, through Cloudflare's API with a token a member
// makes and pastes: DNS records, cache, rules and firewall, certificates, load balancing,
// Workers, Pages, R2, D1, KV, Queues, Vectorize, Hyperdrive, Workflows, AI Gateway,
// tunnels, notifications, and the account's members and audit logs. It is the team's own account,
// so it is served only by the team's connection, and is never priced or routed. (`cloudflare-dns`
// is the other thing: DNS answers for any name, for anyone.)
//
// The operations are Cloudflare's own OpenAPI document (see generate.ts), read as a team's import
// of it is: each operation takes the document's parameters under their own names. What it leaves
// out is in generated/skipped.ts with the reason: what takes or gives a credential (a call's
// request and response are stored), what is not about a team's zones and developer platform, and
// what is not sent as JSON (a Worker's script and assets are uploaded as multipart).
//
// Written from the document, not yet from recorded responses: nothing here has been checked
// against Cloudflare with a token. An invalid token is HTTP 403 with error 9109 (or 401 with
// 1000 from the token verification), which is a refused credential.
//
// A token is made for some permissions and some zones and accounts, and Cloudflare answers 403
// with error 10000 for what it does not reach. That is the token's to widen and not the
// connection's to mend, so it is a rejection and the connection stays in use.

/**
 * Errors that say the token is not one Cloudflare knows: 9109 for a token it does not know, 6003
 * and 6111 (a 400) for one that is not in the form of a token at all, and 1000 for the check of a
 * token.
 */
const REFUSED = new Set([1000, 6003, 6111, 9106, 9109]);

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status !== 400 && response.status !== 403) return undefined;
  const code = at(response.body, "errors", 0, "code");
  if (typeof code === "number" && REFUSED.has(code))
    return "credential_refused";
  // Another 403 is a token that does not reach this zone or account, or lacks the permission.
  return response.status === 403 ? "provider_rejected" : undefined;
};

/**
 * The next page is the one after `result_info.page` while it is not the last, or the cursor that
 * `result_info.cursor` gives, whichever the list pages by.
 */
const PAGES: PaginationDefinition = {
  next: ({ input, response }) => {
    const cursor = at(response.body, "result_info", "cursor");
    if (typeof cursor === "string" && cursor !== "")
      return { query: { ...input.query, cursor } };
    const page = at(response.body, "result_info", "page");
    const total = at(response.body, "result_info", "total_pages");
    return typeof page === "number" && typeof total === "number" && page < total
      ? { query: { ...input.query, page: page + 1 } }
      : null;
  },
};

/** A list that takes `page` or `cursor` is given the paging; nothing else is. */
function paged() {
  return operationsOf(generated).map((operation, index) => {
    const one = generated[index] as Generated;
    const properties = (one.input.properties ?? {}) as Record<string, unknown>;
    const takes = (name: string) =>
      properties[name] !== undefined && one.fields[name] === "query";
    return one.method === "GET" && (takes("page") || takes("cursor"))
      ? { ...operation, pagination: PAGES }
      : operation;
  });
}

export const cloudflare: ProviderDefinition = {
  name: "cloudflare",
  meta: {
    title: "Cloudflare",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Cloudflare account: zones and their DNS, cache and rules, Workers, Pages, R2, D1, KV, Queues and tunnels.",
    homepage: "https://www.cloudflare.com",
    documentation: "https://developers.cloudflare.com/api",
    ask: [
      {
        say: "Point app.example.com at 198.51.100.4, proxied.",
        operation: "dns-records-for-a-zone-create-dns-record",
      },
      {
        say: "Purge the cache of example.com.",
        operation: "zone-purge",
      },
      {
        say: "Which Workers do we have, and when was each last deployed?",
        operation: "list-workers",
      },
    ],
    limits: [
      "It cannot set a secret's value, make a tunnel's token or an API token, or take a password, a private key or a client secret in a request.",
      "It cannot upload a Worker's script or assets, which Cloudflare takes as multipart, or read logs it streams.",
      "It does not reach email routing or sending, Zero Trust, Radar, Magic networking, Stream, Images, the registrar or Logpush.",
      "It reaches only the zones and accounts, with the permissions, that the team's token was made for.",
    ],
    keySource: {
      url: "https://dash.cloudflare.com/profile/api-tokens",
      steps: [
        "Open API Tokens in your profile and create a custom token.",
        "Give it the permissions the work needs (for example Zone DNS, Cache Purge, Workers Scripts), and the zones and accounts it may reach.",
        "Copy the token; Cloudflare shows it once.",
      ],
    },
  },
  hosts: ["https://api.cloudflare.com/client/v4"],
  headers: { Accept: "application/json" },
  auth: {
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(),
};
