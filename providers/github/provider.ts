import {
  at,
  type InputOut,
  type OperationDefinition,
  type PaginationDefinition,
  type ProviderDefinition,
} from "@duang-ai/engine/definition";
import { type Generated, operationsOf } from "../openapi";
import { generated } from "./generated";
import { logo } from "./logo";

// GitHub: a team's repositories, pull requests, issues, Actions runs, releases, security alerts,
// packages, organization and teams, through GitHub's REST API with a token a member makes and
// pastes. It is the team's own account, so it is served only by the team's connection, and is
// never priced or routed.
//
// The operations are GitHub's own OpenAPI document (see generate.ts), read as a team's import of
// it is: each operation takes the document's parameters under their own names. What it leaves
// out is in generated/skipped.ts with the reason: what takes or gives a credential (a call's
// request and response are stored), what is not about a team's repositories and organization, and
// downloads, which are answered with a redirect that a call does not follow.
//
// Written from the document, not yet from recorded responses: nothing here has been checked
// against GitHub with a token. An invalid token is HTTP 401 `Bad credentials`, which the engine
// reads as a refused credential by default.
//
// A token only reaches what it was made for. A fine-grained token has a permission for each area
// and the repositories it was given, and GitHub answers 403 (or 404, for a repository it hides)
// for the rest, which is the token's and not the connection's to mend: so it is a rejection and
// the connection stays in use. A primary or secondary rate limit is 403 or 429.

/** The rate limit's 403, which is not a refused credential. */
const failure: NonNullable<ProviderDefinition["failure"]> = ({ response }) => {
  if (response.status !== 403 && response.status !== 429) return undefined;
  const message = at(response.body, "message");
  if (
    response.headers["x-ratelimit-remaining"] === "0" ||
    (typeof message === "string" && /rate limit/i.test(message))
  )
    return "rate_limited";
  return response.status === 403 ? "provider_rejected" : undefined;
};

/**
 * A page of a list is followed by the one the `Link` header names as `next`: the query of that
 * address is the next page's, whole. `page` and `per_page` are integers in GitHub's document and
 * are in the address as text, so a value is made a number where the operation's input says it is
 * one.
 */
function linkPages(integers: ReadonlySet<string>): PaginationDefinition {
  return {
    next: ({ input, response }) => {
      const next = /<([^>]+)>;\s*rel="next"/.exec(response.headers.link ?? "");
      if (next === null) return null;
      const query: Record<string, string | number> = {};
      for (const [name, value] of new URL(next[1] as string).searchParams)
        query[name] = integers.has(name) ? Number(value) : value;
      return { query: { ...input.query, ...query } } satisfies InputOut;
    },
  };
}

/** A list that GitHub pages, which takes `per_page`, is given the paging; nothing else is. */
function paged(): OperationDefinition[] {
  return operationsOf(generated).map((operation, at) => {
    const one = generated[at] as Generated;
    const properties = (one.input.properties ?? {}) as Record<
      string,
      { type?: string }
    >;
    if (one.method !== "GET" || properties.per_page === undefined)
      return operation;
    const integers = new Set(
      Object.entries(properties)
        .filter(
          ([name, schema]) =>
            one.fields[name] === "query" && schema.type === "integer",
        )
        .map(([name]) => name),
    );
    return { ...operation, pagination: linkPages(integers) };
  });
}

export const github: ProviderDefinition = {
  name: "github",
  meta: {
    title: "GitHub",
    topics: ["code"],
    kind: "app",
    logo,
    summary:
      "A team's repositories on GitHub: pull requests, issues, Actions runs, releases, security alerts, packages and organization.",
    homepage: "https://github.com",
    documentation: "https://docs.github.com/rest",
    ask: [
      {
        say: "Which pull requests are open in our API repository, and which have been waiting longest?",
        operation: "pulls-list",
      },
      {
        say: "List the failed workflow runs of our API repository on main.",
        operation: "actions-list-workflow-runs-for-repo",
      },
      {
        say: "Which Dependabot alerts are open on our repositories?",
        operation: "dependabot-list-alerts-for-repo",
      },
    ],
    limits: [
      "It cannot set a secret's value, make a runner's registration token or an installation's access token, or set a webhook's secret.",
      "It cannot read what secret scanning found, since that is the secret itself.",
      "It cannot download logs, archives or artifacts: GitHub answers those with a redirect to a file.",
      "It does not call GitHub's GraphQL API, GitHub Apps' own endpoints, Codespaces or Copilot.",
      "It reaches only what the team's token was made for: the repositories it was given and the permissions it has.",
    ],
    keySource: {
      url: "https://github.com/settings/personal-access-tokens/new",
      steps: [
        "Open Fine-grained personal access tokens in your developer settings and generate a token.",
        "Choose the organization that owns the repositories as the resource owner, and the repositories the team works in.",
        "Give it the permissions the work needs (for example Contents, Pull requests, Issues and Actions), read or write.",
        "Copy the token; GitHub shows it once.",
      ],
    },
  },
  hosts: ["https://api.github.com"],
  headers: {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "duang fastagent-sh",
  },
  auth: {
    oauth: {
      app: "github",
      authorizeUrl: "https://github.com/login/oauth/authorize",
      tokenUrl: "https://github.com/login/oauth/access_token",
      scopes: ["repo", "read:org", "read:user", "user:email", "workflow"],
      pkce: true,
      clientAuth: "body",
      tokenFormat: "form",
      allowApiKey: true,
      // GitHub returns HTTP 200 with an `error` field on token refusal and comma-delimited scopes.
      extractTokens: (body, status) => {
        const error = at(body, "error");
        if (typeof error === "string" && error !== "") {
          return {
            kind: "refused",
            error:
              error === "bad_verification_code" || error === "expired_token"
                ? "invalid_grant"
                : error,
          };
        }
        if (status !== 200) return { kind: "unavailable" };
        const accessToken = at(body, "access_token");
        if (typeof accessToken !== "string" || accessToken === "")
          return { kind: "unavailable" };
        const refreshToken = at(body, "refresh_token");
        const expiresIn = at(body, "expires_in");
        const refreshExpiresIn = at(body, "refresh_token_expires_in");
        const rawScope = at(body, "scope");
        const scopes =
          typeof rawScope === "string"
            ? rawScope.split(/[\s,]+/).filter((scope) => scope !== "")
            : undefined;
        return {
          kind: "tokens",
          accessToken,
          ...(typeof refreshToken === "string" && refreshToken !== ""
            ? { refreshToken }
            : {}),
          ...(typeof expiresIn === "number" && expiresIn > 0
            ? { expiresIn }
            : {}),
          ...(typeof refreshExpiresIn === "number" && refreshExpiresIn > 0
            ? { refreshExpiresIn }
            : {}),
          ...(scopes !== undefined && scopes.length > 0 ? { scopes } : {}),
        };
      },
      account: {
        url: "https://api.github.com/user",
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "duang fastagent-sh",
        },
        subject: (account) => at(account, "id"),
        label: (account) => at(account, "login"),
        avatar: (account) => at(account, "avatar_url"),
      },
    },
    inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
  },
  failure,
  operations: paged(),
};
