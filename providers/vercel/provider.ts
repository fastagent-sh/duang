import {
  at,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { type Generated, operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// Vercel: a team's projects and deployments, domains and DNS, aliases, Edge Config, firewall,
// feature flags, logs and web analytics, through Vercel's REST API with a token a member makes and
// pastes. It is the team's own account, so it is served only by the team's connection, and is
// never priced or routed.
//
// The operations are Vercel's own OpenAPI document (see generate.ts), read as a team's import of
// it is: each operation takes the document's parameters under their own names. What it leaves out
// is in generated/skipped.ts with the reason: what takes or gives a credential (a call's request
// and response are stored), what is not about a team's projects and deployments, and what is not
// sent as JSON.
//
// Written from the document: nothing here has been checked against Vercel with a token. A token
// Vercel does not know is HTTP 403 with `error.invalidToken: true` (seen with one that was never
// issued), which is a refused credential.
//
// A token is made for a scope (a team, or the personal account) and Vercel answers 403 for what
// it does not reach. That is the token's to widen and not the connection's to mend, so it is a
// rejection and the connection stays in use.

const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status !== 403) return undefined;
  const invalid = at(response.body, "error", "invalidToken");
  const missing = at(response.body, "error", "missingToken");
  return invalid === true || missing === true
    ? "credential_refused"
    : "provider_rejected";
};

/**
 * The next page is named by `pagination.next` (or, in some lists, `nextCursor`), and the list takes
 * it as the parameter it has: `until` where it is a timestamp, `from` where it is an opaque
 * string, or `next` or `cursor`. A list that pages by `page` is followed to its last.
 */
function pages(takes: ReadonlySet<string>): PaginationDefinition {
  return {
    next: ({ input, response }) => {
      const query = input.query;
      const next = at(response.body, "pagination", "next");
      if (typeof next === "number" && takes.has("until"))
        return { query: { ...query, until: next } };
      if (typeof next === "string" && next !== "") {
        for (const name of ["from", "next", "cursor"])
          if (takes.has(name)) return { query: { ...query, [name]: next } };
      }
      const cursor = at(response.body, "nextCursor");
      if (typeof cursor === "string" && cursor !== "" && takes.has("cursor"))
        return { query: { ...query, cursor } };
      const page = at(response.body, "pagination", "page");
      const total = at(response.body, "pagination", "numPages");
      return typeof page === "number" &&
        typeof total === "number" &&
        page < total &&
        takes.has("page")
        ? { query: { ...query, page: page + 1 } }
        : null;
    },
  };
}

/** A list that takes one of the parameters a page is asked with is given the paging. */
function paged() {
  return operationsOf(generated).map((operation, index) => {
    const one = generated[index] as Generated;
    const properties = (one.input.properties ?? {}) as Record<string, unknown>;
    const takes = new Set(
      ["until", "from", "next", "cursor", "page"].filter(
        (name) =>
          properties[name] !== undefined && one.fields[name] === "query",
      ),
    );
    return one.method === "GET" && takes.size > 0
      ? { ...operation, pagination: pages(takes) }
      : operation;
  });
}

export const vercel: ProviderDefinition = {
  name: "vercel",
  meta: {
    title: "Vercel",
    topics: ["cloud"],
    kind: "app",
    logo,
    summary:
      "A team's Vercel account: projects, deployments, domains and DNS, aliases, Edge Config, firewall, feature flags, logs and web analytics.",
    homepage: "https://vercel.com",
    documentation: "https://vercel.com/docs/rest-api",
    ask: [
      {
        say: "Which deployments of our web project failed this week?",
        operation: "get-deployments",
      },
      {
        say: "Roll the production deployment back to the one before it.",
        operation: "request-rollback",
      },
      {
        say: "Point app.example.com at our project.",
        operation: "add-project-domain",
      },
    ],
    limits: [
      "It cannot read or set an environment variable's value, make a token, an SDK key or a bypass secret, or set a deployment's password or a Git access token.",
      "A project's answer can carry the project's environment variables (their values are encrypted unless Vercel says otherwise) and its protection bypass secrets: Vercel gives them in the project itself.",
      "It does not reach Sandboxes, the container registry, remote cache, blob stores, the Marketplace, KMS, log drains, buying a domain or buying credits.",
      "Most operations take `teamId` or `slug` to act for a team and not for the token's own account.",
      "It reaches only the scope the team's token was made for.",
    ],
    keySource: {
      url: "https://vercel.com/account/tokens",
      steps: [
        "Open Tokens in your account settings and create a token.",
        "Choose the team it is for as its scope, and how long it lasts.",
        "Copy the token; Vercel shows it once.",
      ],
    },
  },
  hosts: ["https://api.vercel.com"],
  headers: { Accept: "application/json" },
  auth: {
    oauth: {
      app: "vercel",
      authorizeUrl: "https://vercel.com/oauth/authorize",
      tokenUrl: "https://api.vercel.com/login/oauth/token",
      scopes: ["openid", "email", "profile", "offline_access"],
      authorizeParams: { prompt: "consent" },
      pkce: true,
      clientAuth: "body",
      tokenFormat: "form",
      allowApiKey: true,
      account: {
        url: "https://api.vercel.com/login/oauth/userinfo",
        subject: (account) => at(account, "sub"),
        label: (account) =>
          at(account, "email") ??
          at(account, "preferred_username") ??
          at(account, "name"),
        avatar: (account) => at(account, "picture"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(),
};
