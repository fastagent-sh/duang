import { inspect } from "node:util";
import { compileProvider } from "@duang-ai/engine/compile";
import { at } from "@duang-ai/engine/definition";
import fc from "fast-check";
import { expect, test } from "vitest";
import { MemorySecrets, vaultWith } from "../../test/support/vault";
import { redactSecret } from "./inject";
import {
  authorizationUrl,
  oauthApp,
  readAccount,
  requestTokens,
} from "./oauth";
import { RESPONSE_LIMIT, safeResponse } from "./response";

const rawSecret = { key: "sk-private/+ token" };
const secret = redactSecret(rawSecret);
const injections = [
  { in: "header" as const, name: "Authorization", value: "Bearer {key}" },
];
const response = (body: string, headers: Record<string, string> = {}) =>
  new Response(body, {
    status: 500,
    headers: { "content-type": "application/json", ...headers },
  });

test("redacts decoded JSON keys, strings, nested values and known encodings without changing the provider status", async () => {
  const encoded = encodeURIComponent(rawSecret.key);
  const data = {
    [rawSecret.key]: [
      rawSecret.key,
      encoded,
      encoded.toLowerCase(),
      btoa(rawSecret.key),
      `Bearer ${rawSecret.key}`,
      new URLSearchParams({ v: rawSecret.key }).toString().slice(2),
    ],
    success: false,
  };
  const out = await safeResponse(
    response(JSON.stringify(data)),
    secret,
    injections,
  );
  expect(out.kind).toBe("response");
  if (out.kind !== "response") return;
  expect(out.content.http?.status).toBe(500);
  expect(out.content.data).toEqual({
    "[redacted]": Array(6).fill("[redacted]"),
    success: false,
  });
  const escaped = JSON.stringify({ value: rawSecret.key }).replace(
    "sk-private",
    "\\u0073k-private",
  );
  const second = await safeResponse(response(escaped), secret, injections);
  expect(second.kind === "response" && second.content.data).toEqual({
    value: "[redacted]",
  });
});

test("removes hop-by-hop fields, Connection-nominated fields and stale representation metadata", async () => {
  const out = await safeResponse(
    response('{"ok":true}', {
      connection: "X-Hop, X-Other",
      "x-hop": "private",
      "x-other": "private",
      "set-cookie": "session=secret",
      "content-length": "11",
      etag: "old",
      digest: "old",
      "content-range": "bytes 0-10/100",
      "x-debug": rawSecret.key,
      location: `https://example.test/?key=${encodeURIComponent(rawSecret.key)}`,
      "retry-after": "60",
    }),
    secret,
    injections,
  );
  expect(out.kind).toBe("response");
  if (out.kind !== "response") return;
  expect(out.content.http?.headers).toEqual({
    "content-type": "application/json",
    "x-debug": "[redacted]",
    location: "https://example.test/?key=[redacted]",
    "retry-after": "60",
  });
});

test("redacts Basic pairs and their base64 encoding, including UTF-8", async () => {
  const auth = { login: "zoë", password: "private-password" };
  const pair = `${auth.login}:${auth.password}`;
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(pair)));
  const out = await safeResponse(
    new Response(`${pair} Basic ${encoded}`, {
      headers: { "content-type": "text/plain" },
    }),
    redactSecret(auth),
    [{ in: "basic", username: "{login}", password: "{password}" }],
  );
  expect(out.kind === "response" && out.content.data).toBe(
    "[redacted] Basic [redacted]",
  );
});

test("fails closed on key collisions, marker collisions and malformed or ambiguous JSON", async () => {
  for (const text of [
    '{"a":1,"a":2}',
    '{"x":1e999}',
    '{"x":0.051405071967100757,"x":2}',
    '{"x":0.051405071967100757} trailing',
    '{"x":"\\ud800"}',
    '{"__proto__":1}',
    "not JSON",
  ])
    expect(await safeResponse(response(text), secret, injections)).toEqual({
      kind: "refused",
      reason: "invalid_content",
    });
  expect(
    await safeResponse(
      response(JSON.stringify({ [rawSecret.key]: 1, "[redacted]": 2 })),
      secret,
      injections,
    ),
  ).toEqual({ kind: "refused", reason: "invalid_content" });
  expect(
    await safeResponse(response('"red"'), redactSecret({ key: "red" }), []),
  ).toEqual({
    kind: "refused",
    reason: "invalid_content",
  });
});

test("redacts numeric credentials before rounding and after normalizing exponent notation", async () => {
  const key = "0.99999999999999999";
  const out = await safeResponse(
    response(`{"numeric":${key},"text":"${key}"}`),
    redactSecret({ key }),
    [],
  );
  expect(out.kind === "response" && out.content.data).toEqual({
    numeric: "[redacted]",
    text: "[redacted]",
  });
  const normalized = await safeResponse(
    response('{"numeric":1.23456e5}'),
    redactSecret({ key: "123456" }),
    [],
  );
  expect(normalized.kind === "response" && normalized.content.data).toEqual({
    numeric: "[redacted]",
  });
});

test("refuses binary, compressed, non-UTF-8 and unsupported types before exposing their bytes", async () => {
  for (const headers of [
    { "content-type": "application/octet-stream" },
    { "content-type": "text/html" },
    { "content-type": "application/json", "content-encoding": "gzip" },
    { "content-type": "text/plain; charset=latin1" },
    {},
  ]) {
    let cancelled = false;
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array([65]));
      },
      cancel() {
        cancelled = true;
      },
    });
    expect(
      await safeResponse(new Response(stream, { headers }), secret, injections),
    ).toEqual({ kind: "refused", reason: "unsupported_content" });
    expect(cancelled).toBe(true);
  }
  expect(
    await safeResponse(
      new Response(new Uint8Array([255]), {
        headers: { "content-type": "text/plain" },
      }),
      secret,
      injections,
    ),
  ).toEqual({ kind: "refused", reason: "invalid_content" });

  // `text/javascript` is accepted only when its body is strict JSON (as Apple's iTunes API sends);
  // executable JavaScript payloads are refused as invalid_content.
  const okJsJson = await safeResponse(
    new Response(
      JSON.stringify({ results: [{ title: "ok", leak: rawSecret.key }] }),
      {
        headers: { "content-type": "text/javascript; charset=utf-8" },
      },
    ),
    secret,
    injections,
  );
  expect(okJsJson.kind).toBe("response");
  if (okJsJson.kind === "response") {
    expect(okJsJson.content.data).toEqual({
      results: [{ title: "ok", leak: "[redacted]" }],
    });
  }
  expect(
    await safeResponse(
      new Response("window.alert(1);", {
        headers: { "content-type": "text/javascript; charset=utf-8" },
      }),
      secret,
      injections,
    ),
  ).toEqual({ kind: "refused", reason: "invalid_content" });
});

test("enforces the byte limit during streaming rather than trusting Content-Length", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array(RESPONSE_LIMIT));
      c.enqueue(new Uint8Array([1]));
    },
    cancel() {
      cancelled = true;
    },
  });
  expect(
    await safeResponse(
      new Response(stream, {
        headers: { "content-type": "text/plain", "content-length": "1" },
      }),
      redactSecret({}),
      [],
    ),
  ).toEqual({ kind: "refused", reason: "too_large" });
  expect(cancelled).toBe(true);
  const exact = await safeResponse(
    new Response("x".repeat(RESPONSE_LIMIT), {
      headers: { "content-type": "text/plain" },
    }),
    redactSecret({}),
    [],
  );
  expect(
    exact.kind === "response" && (exact.content.data as string).length,
  ).toBe(RESPONSE_LIMIT);
});

test("stream errors and empty responses never expose internal errors or invent JSON data", async () => {
  const stream = new ReadableStream({
    start(c) {
      c.error(new Error(rawSecret.key));
    },
  });
  expect(
    await safeResponse(
      new Response(stream, { headers: { "content-type": "text/plain" } }),
      secret,
      injections,
    ),
  ).toEqual({ kind: "refused", reason: "read_failed" });
  const out = await safeResponse(
    new Response(null, { status: 204 }),
    secret,
    injections,
  );
  expect(out).toEqual({
    kind: "response",
    content: { http: { status: 204, headers: {} } },
  });
});

test("redaction invariant: arbitrary secrets and their encodings never cross safeResponse", async () => {
  const token = fc.stringMatching(/^[A-Za-z0-9_/+=-]{12,28}$/);
  await fc.assert(
    fc.asyncProperty(token, fc.boolean(), async (key, asJson) => {
      const encoded = encodeURIComponent(key);
      const forms = [
        key,
        encoded,
        encoded.replace(/%[0-9A-F]{2}/g, (part) => part.toLowerCase()),
        new URLSearchParams({ v: key }).toString().slice(2),
        btoa(key),
      ];
      const payload = asJson
        ? JSON.stringify({
            echo: forms,
            nested: { [key]: `Bearer ${key}` },
            ok: true,
          })
        : forms.join(" ");
      const res = new Response(payload, {
        status: 200,
        headers: {
          "content-type": asJson ? "application/json" : "text/plain",
          "x-echo": `prefix-${encoded}`,
          "x-raw": key,
        },
      });
      const out = await safeResponse(res, redactSecret({ key }), [
        { in: "header", name: "Authorization", value: "Bearer {key}" },
      ]);
      expect(out.kind).toBe("response");
      if (out.kind !== "response") return;
      const serialized = JSON.stringify(out.content);
      for (const form of forms) {
        expect(serialized).not.toContain(form);
      }
    }),
    { numRuns: 50 },
  );
});

test("redaction invariant: numeric secrets, JSON-escaped quotes/backslashes, and secret header names never leak", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.stringMatching(/^[1-9][0-9]{17,22}$/),
      fc.stringMatching(/^[a-z0-9]{10,16}$/),
      async (numericSecret, suffix) => {
        const quotedSecret = `sk-"${suffix}\\end`;
        const body = `{"num":${numericSecret},"quoted":${JSON.stringify(quotedSecret)},"ok":true}`;
        const res = new Response(body, {
          status: 200,
          headers: {
            "content-type": "application/json",
            [`x-${suffix}`]: "dropped-by-name",
            "x-val": quotedSecret,
          },
        });
        const out = await safeResponse(
          res,
          redactSecret({
            num: numericSecret,
            quoted: quotedSecret,
            hdr: suffix,
          }),
          [],
        );
        expect(out.kind).toBe("response");
        if (out.kind !== "response") return;
        const serialized = JSON.stringify(out.content);
        expect(serialized).not.toContain(numericSecret);
        expect(serialized).not.toContain(quotedSecret);
        expect(serialized).not.toContain(suffix);
        expect(out.content.http.headers[`x-${suffix}`]).toBeUndefined();
      },
    ),
    { numRuns: 40 },
  );
});

test("Redacted Secret and OAuthApp never expose plaintext through string, JSON, or inspect", () => {
  const token = "sk-super-secret-value";
  const wrapped = redactSecret({ key: token });
  const app = oauthApp("client-1", token);

  for (const rendered of [
    String(wrapped),
    `${wrapped}`,
    JSON.stringify(wrapped),
    JSON.stringify({ secret: wrapped }),
    inspect(wrapped),
    String(app.clientSecret),
    JSON.stringify(app),
    inspect(app),
  ]) {
    expect(rendered).toContain("<redacted>");
    expect(rendered).not.toContain(token);
  }
});

test("keeps host-only tenant labels intact in responses while still redacting secret fields", async () => {
  // "red" is a substring of "[redacted]"; as a host-only subdomain label it must neither be
  // stripped from store URLs nor trigger the short-secret marker collision refusal.
  const out = await safeResponse(
    response(
      JSON.stringify({
        domain: "red.myshopify.com",
        leaked: "shpat_live_987654321",
      }),
    ),
    redactSecret({ shop: "red", accessToken: "shpat_live_987654321" }),
    [
      { in: "host", value: "{shop}" },
      { in: "header", name: "X-Shopify-Access-Token", value: "{accessToken}" },
    ],
  );
  expect(out).toEqual({
    kind: "response",
    content: {
      http: { status: 500, headers: { "content-type": "application/json" } },
      data: { domain: "red.myshopify.com", leaked: "[redacted]" },
    },
  });
});

test("keeps provider host-only labels intact when an operation override omits the host injection", async () => {
  // "de" is a substring of "[redacted]"; control-silo operations that override `inject` to omit
  // `{region}` must still recognize `region` as host-only from provider injections.
  const out = await safeResponse(
    response(
      JSON.stringify({
        region: "de",
        description: "details",
        leaked: "sntryu_live_987654321",
      }),
    ),
    redactSecret({ region: "de", key: "sntryu_live_987654321" }),
    [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    [
      { in: "host", value: "{region}" },
      { in: "header", name: "Authorization", value: "Bearer {key}" },
    ],
  );
  expect(out).toEqual({
    kind: "response",
    content: {
      http: { status: 500, headers: { "content-type": "application/json" } },
      data: { region: "de", description: "details", leaked: "[redacted]" },
    },
  });
});

test("readAccount appends account params, preserves https avatars, and drops unsafe avatar URLs", async () => {
  const seenUrls: string[] = [];
  const oauth = {
    app: "x",
    authorizeUrl: "https://x.com/i/oauth2/authorize",
    tokenUrl: "https://api.x.com/2/oauth2/token",
    scopes: ["users.read"],
    scopeSeparator: " " as const,
    authorizeParams: {},
    appFields: [],
    pkce: true,
    clientAuth: "basic" as const,
    tokenFormat: "form" as const,
    clientOwnership: "deployment" as const,
    allowApiKey: false,
    account: {
      url: "https://api.x.com/2/users/me",
      params: { "user.fields": "profile_image_url" },
      subject: (body: unknown) => (body as { data?: { id?: string } }).data?.id,
      label: (body: unknown) =>
        (body as { data?: { username?: string } }).data?.username,
      avatar: (body: unknown) =>
        (body as { data?: { profile_image_url?: string } }).data
          ?.profile_image_url,
    },
  };
  const tokens = { access: "tok-1" };

  const ok = await readAccount(oauth, tokens, {
    now: () => 0,
    destinations: { ports: [443] },
    fetch: async (request) => {
      seenUrls.push(request.url);
      return new Response(
        JSON.stringify({
          data: {
            id: "123",
            username: "fastagent_sh",
            profile_image_url:
              "https://pbs.twimg.com/profile_images/1/avatar_normal.jpg",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  });
  expect(seenUrls).toEqual([
    "https://api.x.com/2/users/me?user.fields=profile_image_url",
  ]);
  expect(ok).toEqual({
    subject: "123",
    label: "fastagent_sh",
    avatar: "https://pbs.twimg.com/profile_images/1/avatar_normal.jpg",
  });

  const unsafe = await readAccount(oauth, tokens, {
    now: () => 0,
    destinations: { ports: [443] },
    fetch: async () =>
      new Response(
        JSON.stringify({
          data: {
            id: "123",
            username: "fastagent_sh",
            profile_image_url: "javascript:alert(1)",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  });
  expect(unsafe).toEqual({
    subject: "123",
    label: "fastagent_sh",
  });

  // OIDC id_token path (used by Google OAuth providers) reads `picture` without an extra HTTP fetch.
  const payload = Buffer.from(
    JSON.stringify({
      sub: "g-1",
      email: "user@example.com",
      picture: "https://lh3.googleusercontent.com/a/avatar=s96-c",
    }),
  ).toString("base64url");
  const oidcOAuth = {
    ...oauth,
    app: "google",
    account: {
      subject: (claims: unknown) => (claims as { sub?: string }).sub,
      label: (claims: unknown) => (claims as { email?: string }).email,
      avatar: (claims: unknown) => (claims as { picture?: string }).picture,
    },
  };
  let fetched = false;
  const fromIdToken = await readAccount(
    oidcOAuth,
    { access: "tok-g", idToken: `eyJhbGciOiJub25lIn0.${payload}.sig` },
    {
      now: () => 0,
      destinations: { ports: [443] },
      fetch: async () => {
        fetched = true;
        return new Response("", { status: 500 });
      },
    },
  );
  expect(fetched).toBe(false);
  expect(fromIdToken).toEqual({
    subject: "g-1",
    label: "user@example.com",
    avatar: "https://lh3.googleusercontent.com/a/avatar=s96-c",
  });

  const commaUrl = new URL(
    authorizationUrl(
      {
        ...oidcOAuth,
        scopes: ["openid", "email", "ZohoMail.messages.ALL"],
        scopeSeparator: ",",
      },
      oauthApp("cid-1", "csec-1"),
      {
        state: "st-1",
        challenge: "ch-1",
        redirectUri: "https://duang.ai/connect/callback",
      },
    ),
  );
  expect(commaUrl.searchParams.get("scope")).toBe(
    "openid,email,ZohoMail.messages.ALL",
  );

  // Empty scopes (e.g. Notion) omit the `scope` query parameter.
  const noScopeUrl = new URL(
    authorizationUrl(
      {
        ...oidcOAuth,
        scopes: [],
        authorizeParams: { owner: "user" },
        pkce: false,
      },
      oauthApp("cid-1", "csec-1"),
      {
        state: "st-1",
        challenge: "ch-1",
        redirectUri: "https://duang.ai/connect/callback",
      },
    ),
  );
  expect(noScopeUrl.searchParams.has("scope")).toBe(false);
  expect(noScopeUrl.searchParams.get("owner")).toBe("user");
  expect(noScopeUrl.searchParams.has("code_challenge")).toBe(false);
});

test("readAccount sends POST method, static headers, and JSON body without allowing headers to override Authorization", async () => {
  const seen: { method: string; headers: Headers; body: string }[] = [];
  const oauth = compileProvider({
    name: "linear-test",
    hosts: ["https://api.linear.app"],
    auth: {
      oauth: {
        app: "linear",
        authorizeUrl: "https://linear.app/oauth/authorize",
        tokenUrl: "https://api.linear.app/oauth/token",
        scopeSeparator: ",",
        scopes: ["read"],
        account: {
          url: "https://api.linear.app/graphql",
          method: "POST",
          headers: { "X-Custom": "duang" },
          body: { query: "{ viewer { id email avatarUrl } }" },
          subject: (account) => at(account, "data", "viewer", "id"),
          label: (account) => at(account, "data", "viewer", "email"),
          avatar: (account) => at(account, "data", "viewer", "avatarUrl"),
        },
      },
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    },
    operations: [],
  }).auth?.oauth;
  expect(oauth).toBeDefined();

  const profile = await readAccount(
    oauth as NonNullable<typeof oauth>,
    { access: "lin-tok-1" },
    {
      now: () => 0,
      destinations: { ports: [443] },
      fetch: async (req) => {
        seen.push({
          method: req.method,
          headers: req.headers,
          body: await req.text(),
        });
        return new Response(
          JSON.stringify({
            data: {
              viewer: {
                id: "usr-1",
                email: "dev@duang.example",
                avatarUrl: "https://cdn.linear.app/a.png",
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    },
  );
  expect(seen).toHaveLength(1);
  expect(seen[0]?.method).toBe("POST");
  expect(seen[0]?.headers.get("authorization")).toBe("Bearer lin-tok-1");
  expect(seen[0]?.headers.get("x-custom")).toBe("duang");
  expect(seen[0]?.headers.get("content-type")).toBe(
    "application/json; charset=utf-8",
  );
  expect(JSON.parse(seen[0]?.body ?? "{}")).toEqual({
    query: "{ viewer { id email avatarUrl } }",
  });
  expect(profile).toEqual({
    subject: "usr-1",
    label: "dev@duang.example",
    avatar: "https://cdn.linear.app/a.png",
  });
});

test("dual-mode allowApiKey provider routes pasted API keys and OAuth tokens with distinct injections without redacting internal markers", async () => {
  const linearLike = compileProvider({
    name: "linear-dual",
    hosts: ["https://api.linear.app"],
    auth: {
      oauth: {
        app: "linear",
        authorizeUrl: "https://linear.app/oauth/authorize",
        tokenUrl: "https://api.linear.app/oauth/token",
        scopeSeparator: ",",
        scopes: ["read", "write"],
        allowApiKey: true,
        inject: [
          { in: "header", name: "Authorization", value: "Bearer {key}" },
        ],
        account: {
          url: "https://api.linear.app/graphql",
          method: "POST",
          body: { query: "{ viewer { id email } }" },
          subject: (account) => at(account, "data", "viewer", "id"),
          label: (account) => at(account, "data", "viewer", "email"),
        },
      },
      inject: [{ in: "header", name: "Authorization", value: "{key}" }],
    },
    operations: [],
  });
  const providers = {
    async find(_team: string, name: string) {
      return name === "linear-dual"
        ? { provider: linearLike, source: "catalog" as const }
        : undefined;
    },
    async list() {
      return [{ provider: linearLike, source: "catalog" as const }];
    },
  };
  const authHeaders: string[] = [];
  const store = new MemorySecrets();

  // 1. Deployment without OAuth app still accepts and sends pasted API keys using `auth.inject` (`{key}`).
  const apiOnlyVault = await vaultWith(
    store,
    async (req) => {
      authHeaders.push(req.headers.get("authorization") ?? "");
      return new Response(JSON.stringify({ ok: true, oauth: "preserved" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
    undefined,
    providers,
  );
  const storedKey = await apiOnlyVault.store({
    teamId: "team-1",
    provider: "linear-dual",
    secret: redactSecret({ key: "lin_api_secret_123" }),
  });
  expect(storedKey.kind).toBe("stored");
  if (storedKey.kind !== "stored") return;
  const keyReply = await apiOnlyVault.send({
    teamId: "team-1",
    secretRef: storedKey.secretRef,
    request: {
      provider: "linear-dual",
      method: "POST",
      url: "https://api.linear.app/graphql",
      headers: {},
    },
  });
  expect(keyReply.kind).toBe("response");
  expect(authHeaders[0]).toBe("lin_api_secret_123");

  // 2. Deployment with OAuth app authorizes OAuth tokens and sends `oauth.inject` (`Bearer {key}`).
  const oauthVault = await vaultWith(
    store,
    async (req) => {
      if (req.url === "https://api.linear.app/oauth/token") {
        return new Response(
          JSON.stringify({
            access_token: "lin_oauth_tok_456",
            refresh_token: "lin_ref_789",
            expires_in: 3600,
            scope: "read write",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      const bodyText = await req.text();
      if (bodyText.includes("viewer")) {
        return new Response(
          JSON.stringify({
            data: { viewer: { id: "usr-1", email: "dev@duang.example" } },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      authHeaders.push(req.headers.get("authorization") ?? "");
      return new Response(
        JSON.stringify({ ok: true, oauth: "preserved", kind: "true" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
    undefined,
    providers,
    { oauthApps: { linear: oauthApp("cid", "csec") } },
  );
  const authorized = await oauthVault.authorize({
    teamId: "team-1",
    provider: "linear-dual",
    code: "code-1",
    verifier: "ver-1",
    redirectUri: "https://duang.ai/connect/callback",
  });
  expect(authorized.kind).toBe("stored");
  if (authorized.kind !== "stored") return;
  const oauthReply = await oauthVault.send({
    teamId: "team-1",
    secretRef: authorized.secretRef,
    request: {
      provider: "linear-dual",
      method: "POST",
      url: "https://api.linear.app/graphql",
      headers: {},
    },
  });
  expect(oauthReply.kind).toBe("response");
  if (oauthReply.kind !== "response") return;
  expect(authHeaders[1]).toBe("Bearer lin_oauth_tok_456");
  // Internal OAuth marker must never leak into redaction patterns.
  expect(oauthReply.content.data).toEqual({
    ok: true,
    oauth: "preserved",
    kind: "true",
  });
});

test("requestTokens parses non-standard provider token responses via extractTokens", async () => {
  const { github } = await import("../../../../providers/github/provider");
  const { slack } = await import("../../../../providers/slack/provider");
  const { hubspot } = await import("../../../../providers/hubspot/provider");
  const app = oauthApp("cid", "csec");
  const transport = (body: unknown, status = 200) => ({
    now: () => 1_000_000,
    destinations: { ports: [443] },
    fetch: async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  });

  // GitHub HTTP 200 error & comma-delimited scopes
  const ghOAuth = compileProvider(github).auth?.oauth;
  expect(ghOAuth).toBeDefined();
  expect(
    await requestTokens(
      ghOAuth as NonNullable<typeof ghOAuth>,
      app,
      { grant_type: "authorization_code", code: "bad" },
      transport({ error: "bad_verification_code" }),
    ),
  ).toEqual({ kind: "refused", error: "invalid_grant" });
  expect(
    await requestTokens(
      ghOAuth as NonNullable<typeof ghOAuth>,
      app,
      { grant_type: "authorization_code", code: "ok" },
      transport({
        access_token: "gho_123",
        scope: "repo,read:org",
        expires_in: 28800,
        refresh_token: "ghr_456",
      }),
    ),
  ).toEqual({
    kind: "tokens",
    tokens: {
      access: "gho_123",
      refresh: "ghr_456",
      accessExpiresAt: 1_000_000 + 28800 * 1000,
      scopes: ["repo", "read:org"],
    },
  });

  // Slack HTTP 200 { ok: false } & comma-delimited bot scopes
  const slackOAuth = compileProvider(slack).auth?.oauth;
  expect(slackOAuth).toBeDefined();
  expect(
    await requestTokens(
      slackOAuth as NonNullable<typeof slackOAuth>,
      app,
      { grant_type: "authorization_code", code: "bad" },
      transport({ ok: false, error: "invalid_code" }),
    ),
  ).toEqual({ kind: "refused", error: "invalid_grant" });
  expect(
    await requestTokens(
      slackOAuth as NonNullable<typeof slackOAuth>,
      app,
      { grant_type: "authorization_code", code: "ok" },
      transport({
        ok: true,
        access_token: "xoxb-123",
        scope: "channels:read,chat:write",
      }),
    ),
  ).toEqual({
    kind: "tokens",
    tokens: {
      access: "xoxb-123",
      scopes: ["channels:read", "chat:write"],
    },
  });

  // HubSpot JSON array `scopes`
  const hsOAuth = compileProvider(hubspot).auth?.oauth;
  expect(hsOAuth).toBeDefined();
  expect(
    await requestTokens(
      hsOAuth as NonNullable<typeof hsOAuth>,
      app,
      { grant_type: "authorization_code", code: "ok" },
      transport({
        access_token: "hs_123",
        refresh_token: "hs_ref",
        expires_in: 1800,
        scopes: ["oauth", "crm.objects.contacts.read"],
      }),
    ),
  ).toEqual({
    kind: "tokens",
    tokens: {
      access: "hs_123",
      refresh: "hs_ref",
      accessExpiresAt: 1_000_000 + 1800 * 1000,
      scopes: ["oauth", "crm.objects.contacts.read"],
    },
  });
});

test("requestTokens uses refreshUrl for refresh_token grants when configured (Figma)", async () => {
  const { figma } = await import("../../../../providers/figma/provider");
  const figmaOAuth = compileProvider(figma).auth?.oauth;
  expect(figmaOAuth).toBeDefined();
  const seenUrls: string[] = [];
  const transport = {
    now: () => 1_000_000,
    destinations: { ports: [443] },
    fetch: async (req: Request) => {
      seenUrls.push(req.url);
      return new Response(
        JSON.stringify({
          access_token: "fig_tok",
          refresh_token: "fig_ref",
          expires_in: 7776000,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  };
  await requestTokens(
    figmaOAuth as NonNullable<typeof figmaOAuth>,
    oauthApp("cid", "csec"),
    { grant_type: "authorization_code", code: "c1" },
    transport,
  );
  await requestTokens(
    figmaOAuth as NonNullable<typeof figmaOAuth>,
    oauthApp("cid", "csec"),
    { grant_type: "refresh_token", refresh_token: "fig_ref" },
    transport,
  );
  expect(seenUrls).toEqual([
    "https://api.figma.com/v1/oauth/token",
    "https://api.figma.com/v1/oauth/refresh",
  ]);
});

test("vault.store rejects malformed host-prefix subdomain labels immediately (Shopify shop field)", async () => {
  const { shopify } = await import("../../../../providers/shopify/provider");
  const compiled = compileProvider(shopify);
  const store = new MemorySecrets();
  const vault = await vaultWith(
    store,
    async () => new Response("{}", { status: 200 }),
    undefined,
    {
      async find(_team, name) {
        return name === "shopify"
          ? { provider: compiled, source: "catalog" as const }
          : undefined;
      },
      async list() {
        return [{ provider: compiled, source: "catalog" as const }];
      },
    },
  );
  const badUrl = await vault.store({
    teamId: "team-1",
    provider: "shopify",
    secret: redactSecret({
      shop: "https://my-brand.myshopify.com",
      clientId: "cid",
      clientSecret: "shpss_123",
    }),
  });
  expect(badUrl.kind).toBe("invalid_secret");
  const badDomain = await vault.store({
    teamId: "team-1",
    provider: "shopify",
    secret: redactSecret({
      shop: "my-brand.myshopify.com",
      clientId: "cid",
      clientSecret: "shpss_123",
    }),
  });
  expect(badDomain.kind).toBe("invalid_secret");
  const ok = await vault.store({
    teamId: "team-1",
    provider: "shopify",
    secret: redactSecret({
      shop: "my-brand",
      clientId: "cid",
      clientSecret: "shpss_123",
    }),
  });
  expect(ok.kind).toBe("stored");
});
