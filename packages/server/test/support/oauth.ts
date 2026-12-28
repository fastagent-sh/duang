import { compileProvider } from "@duang-ai/engine/compile";
import {
  at,
  type Injection,
  type Json,
  type Provider,
} from "@duang-ai/engine/definition";
import { type OAuthApps, oauthApp } from "../../src/credentials/oauth";

/** The deployment's app for the test provider. */
export const APPS: OAuthApps = {
  sheets: oauthApp("client-1", "client-secret-1"),
};

/** A provider connected with OAuth, as a catalog would ship it; `oauth` changes its settings. */
export function sheets(
  oauth: Record<string, unknown> = {},
  inject: readonly Injection[] = [
    { in: "header", name: "Authorization", value: "Bearer {key}" },
  ],
): Provider {
  return compileProvider({
    name: "sheets",
    hosts: ["https://api.sheets.test"],
    auth: {
      inject,
      oauth: {
        app: "sheets",
        authorizeUrl: "https://auth.sheets.test/authorize",
        tokenUrl: "https://auth.sheets.test/token",
        scopes: ["openid", "email", "sheets.read"],
        authorizeParams: { access_type: "offline" },
        account: {
          subject: (account: Json) => at(account, "sub"),
          label: (account: Json) => at(account, "email"),
        },
        ...oauth,
      },
    },
    operations: [
      {
        name: "values",
        meta: {
          summary: "The values of a range.",
          description: "Reads the values of a range of a sheet.",
        },
        effect: "read",
        scopes: ["sheets.read"],
        input: {
          type: "object",
          properties: {
            query: {
              type: "object",
              properties: { range: { type: "string", minLength: 1 } },
              required: ["range"],
            },
          },
          required: ["query"],
          additionalProperties: false,
        },
        request: { method: "GET", path: "/v1/values" },
      },
    ],
  });
}

export const idToken = (claims: object) =>
  `e30.${btoa(JSON.stringify(claims)).replaceAll("=", "")}.sig`;

/**
 * An authorization server and the API behind it. Each access token it hands out is `access-<n>`
 * and each refresh token `refresh-<n>`; the API accepts only the access tokens that are live.
 */
export function authorizationServer(
  options: {
    expiresIn?: number;
    rotate?: boolean;
    refreshTokens?: boolean;
    scope?: string;
    claims?: object | null;
  } = {},
) {
  let issued = 0;
  const live = new Set<string>();
  const refreshes = new Set<string>();
  const forms: URLSearchParams[] = [];
  const headers: Headers[] = [];
  const api: string[] = [];
  const apiHeaders: Headers[] = [];
  let refusal: { status: number; error: string } | undefined;
  let down = false;
  let rejecting = false;
  const issue = (withRefresh: boolean) => {
    issued += 1;
    const access = `access-${issued}`;
    live.add(access);
    const refresh = `refresh-${issued}`;
    if (withRefresh) refreshes.add(refresh);
    return Response.json({
      access_token: access,
      token_type: "Bearer",
      ...(options.expiresIn === undefined
        ? {}
        : { expires_in: options.expiresIn }),
      ...(withRefresh ? { refresh_token: refresh } : {}),
      ...(options.scope === undefined ? {} : { scope: options.scope }),
      ...(options.claims === null
        ? {}
        : {
            id_token: idToken(
              options.claims ?? { sub: "user-42", email: "alice@acme.test" },
            ),
          }),
    });
  };
  return {
    forms,
    headers,
    api,
    /** The headers of each request to the API. */
    apiHeaders,
    live,
    get issued() {
      return issued;
    },
    refuse(status: number, error: string) {
      refusal = { status, error };
    },
    allow() {
      refusal = undefined;
    },
    goDown() {
      down = true;
    },
    /** The API refuses every token, however new. */
    refuseTokens() {
      rejecting = true;
    },
    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url);
      if (url.origin === "https://auth.sheets.test") {
        if (down) throw new TypeError("fetch failed");
        const form = new URLSearchParams(await request.text());
        forms.push(form);
        headers.push(request.headers);
        if (refusal !== undefined)
          return Response.json(
            { error: refusal.error },
            { status: refusal.status },
          );
        if (form.get("grant_type") === "authorization_code")
          return form.get("code") === "good-code"
            ? issue(options.refreshTokens !== false)
            : Response.json({ error: "invalid_grant" }, { status: 400 });
        const refresh = form.get("refresh_token") ?? "";
        if (!refreshes.has(refresh))
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        if (options.rotate) refreshes.delete(refresh);
        return issue(options.rotate === true);
      }
      const token = request.headers.get("authorization")?.slice(7) ?? "";
      api.push(token);
      apiHeaders.push(request.headers);
      return live.has(token) && !rejecting
        ? Response.json({ rows: [[1]], token })
        : Response.json({ error: "unauthenticated" }, { status: 401 });
    },
  };
}
