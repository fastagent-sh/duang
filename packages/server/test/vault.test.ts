import { compileProvider } from "@duang-ai/engine/compile";
import { at, type Json, type Provider } from "@duang-ai/engine/definition";
import type { PreparedRequest } from "@duang-ai/engine/request";
import { Redacted } from "effect";
import { expect, test } from "vitest";
import { redactSecret } from "../src/credentials/inject";
import { type OAuthApps, oauthApp } from "../src/credentials/oauth";
import { scopeOf } from "../src/credentials/scope";
import { exchangeToken } from "../src/credentials/token-exchange";
import { PUBLIC_DESTINATIONS } from "../src/providers/destination";
import type {
  ProviderDirectory,
  ProviderSource,
} from "../src/providers/directory";
import { APPS, authorizationServer as server, sheets } from "./support/oauth";
import {
  base64Key,
  HUNTER,
  MemorySecrets,
  request,
  vaultWith,
} from "./support/vault";

const KEY = "hunter-key-0123456789";
const FIND_URL = "https://api.hunter.io/v2/email-finder?domain=reddit.com";

/** What the provider received, and a canned answer. */
function provider(answer: () => Response = () => Response.json({ ok: true })) {
  const received: Request[] = [];
  return {
    received,
    fetch: async (outgoing: Request) => {
      received.push(outgoing);
      return answer();
    },
  };
}

async function stored(secrets = new MemorySecrets(), upstream = provider()) {
  const vault = await vaultWith(secrets, upstream.fetch);
  const result = await vault.store({
    teamId: "team-a",
    provider: "hunter",
    secret: redactSecret({ key: KEY }),
  });
  if (result.kind !== "stored") throw new Error("The secret was not stored");
  return { vault, secrets, upstream, ref: result.secretRef };
}

test("the provider receives the credential where its definition puts it, and the answer comes back without it", async () => {
  const upstream = provider(() =>
    Response.json({ echoed: `key=${KEY}`, [KEY]: true }),
  );
  const { vault, ref } = await stored(new MemorySecrets(), upstream);
  const sent = await vault.send({
    teamId: "team-a",
    secretRef: ref,
    request: request(FIND_URL),
  });
  expect(upstream.received).toHaveLength(1);
  expect(upstream.received[0]?.headers.get("x-api-key")).toBe(KEY);
  expect(JSON.stringify(sent)).not.toContain(KEY);
  expect(sent).toMatchObject({
    kind: "response",
    content: { http: { status: 200 }, data: { echoed: "key=[redacted]" } },
  });
});

test("a ciphertext copied to another team or another reference does not open", async () => {
  const { vault, secrets, ref } = await stored();
  const row = secrets.rows.get(ref);
  if (!row) throw new Error("Missing row");
  secrets.rows.set("sec_copy", { ...row, ref: "sec_copy" });
  secrets.rows.set("sec_other_team", {
    ...row,
    ref: "sec_other_team",
    teamId: "team-b",
  });
  // Team B needs a data key of its own to even try; give it one by storing a secret there.
  await vault.store({
    teamId: "team-b",
    provider: "hunter",
    secret: redactSecret({ key: "another-key" }),
  });
  for (const [teamId, secretRef] of [
    ["team-a", "sec_copy"],
    ["team-b", "sec_other_team"],
  ] as const)
    await expect(
      vault.send({ teamId, secretRef, request: request(FIND_URL) }),
    ).rejects.toThrow("cannot be opened");
});

test("another team's reference is the same as none", async () => {
  const { vault, upstream, ref } = await stored();
  expect(
    await vault.send({
      teamId: "team-b",
      secretRef: ref,
      request: request(FIND_URL),
    }),
  ).toEqual({ kind: "not_sent", reason: "unknown_secret" });
  await vault.remove("team-b", ref);
  expect(
    await vault.send({
      teamId: "team-a",
      secretRef: ref,
      request: request(FIND_URL),
    }),
  ).toMatchObject({ kind: "response" });
  expect(upstream.received).toHaveLength(1);
});

test("the credential is not sent to an address outside its provider's hosts", async () => {
  const { vault, upstream, ref } = await stored();
  for (const url of [
    "https://evil.example/v2/email-finder",
    "https://api.hunter.io/v3/email-finder",
    "https://api.hunter.io/v2evil",
    "https://api.hunter.io.evil.example/v2/x",
    "http://api.hunter.io/v2/x",
  ])
    expect(
      await vault.send({
        teamId: "team-a",
        secretRef: ref,
        request: request(url),
      }),
    ).toMatchObject({ kind: "not_sent" });
  expect(upstream.received).toHaveLength(0);
});

test("a secret is only used for the provider it was stored for", async () => {
  const { vault, upstream, ref } = await stored();
  expect(
    await vault.send({
      teamId: "team-a",
      secretRef: ref,
      request: { ...request(FIND_URL), provider: "other" },
    }),
  ).toEqual({ kind: "not_sent", reason: "provider_mismatch" });
  expect(upstream.received).toHaveLength(0);
});

test("a redirect is not followed", async () => {
  const upstream = provider(
    () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://evil.example/" },
      }),
  );
  const { vault, ref } = await stored(new MemorySecrets(), upstream);
  expect(upstream.received).toHaveLength(0);
  const sent = await vault.send({
    teamId: "team-a",
    secretRef: ref,
    request: request(FIND_URL),
  });
  expect(upstream.received[0]?.redirect).toBe("manual");
  expect(sent).toMatchObject({
    kind: "response",
    content: { http: { status: 302 } },
  });
});

test("no answer is reported as unknown, with no trace of the credential", async () => {
  const { vault, ref } = await stored(new MemorySecrets(), {
    received: [],
    fetch: async () => {
      throw new Error(`connection to a host with ${KEY} failed`);
    },
  });
  const sent = await vault.send({
    teamId: "team-a",
    secretRef: ref,
    request: request(FIND_URL),
  });
  expect(sent).toEqual({ kind: "no_answer" });
});

test("a secret must have exactly the fields the provider declares, and a refusal names no value", async () => {
  const vault = await vaultWith(new MemorySecrets(), provider().fetch);
  for (const secret of [{}, { key: "" }, { key: KEY, extra: KEY }]) {
    const result = await vault.store({
      teamId: "team-a",
      provider: "hunter",
      secret: redactSecret(secret),
    });
    expect(result.kind).toBe("invalid_secret");
    expect(JSON.stringify(result)).not.toContain(KEY);
  }
  expect(
    await vault.store({
      teamId: "team-a",
      provider: "nope",
      secret: redactSecret({ key: KEY }),
    }),
  ).toEqual({ kind: "unknown_provider" });
});

test("a data key sealed by an older key still opens after the keys are replaced", async () => {
  const secrets = new MemorySecrets();
  const upstream = provider();
  const first = await vaultWith(secrets, upstream.fetch, `k1:${base64Key(1)}`);
  const made = await first.store({
    teamId: "team-a",
    provider: "hunter",
    secret: redactSecret({ key: KEY }),
  });
  if (made.kind !== "stored") throw new Error("Not stored");
  const replaced = await vaultWith(
    secrets,
    upstream.fetch,
    `k2:${base64Key(2)},k1:${base64Key(1)}`,
  );
  expect(
    await replaced.send({
      teamId: "team-a",
      secretRef: made.secretRef,
      request: request(FIND_URL),
    }),
  ).toMatchObject({ kind: "response" });
  await replaced.store({
    teamId: "team-b",
    provider: "hunter",
    secret: redactSecret({ key: KEY }),
  });
  expect(secrets.dataKeys.get("team-a")?.keyId).toBe("k1");
  expect(secrets.dataKeys.get("team-b")?.keyId).toBe("k2");
  const withoutOld = await vaultWith(
    secrets,
    upstream.fetch,
    `k2:${base64Key(2)}`,
  );
  await expect(
    withoutOld.send({
      teamId: "team-a",
      secretRef: made.secretRef,
      request: request(FIND_URL),
    }),
  ).rejects.toThrow("unknown key");
});

// A directory whose definition of Hunter can be replaced between storing a secret and using it,
// as a definition kept in a database can be by whoever can write there.
function changing(source: ProviderSource = "custom") {
  let current: Provider = HUNTER;
  let from = source;
  return {
    directory: {
      find: async () => ({ provider: current, source: from }),
      list: async () => [{ provider: current, source: from }],
    } satisfies ProviderDirectory,
    become(next: (given: Provider) => Provider) {
      current = next(HUNTER);
    },
    cameFrom(next: ProviderSource) {
      from = next;
    },
  };
}

async function storedUnder(changes: ReturnType<typeof changing>) {
  const secrets = new MemorySecrets();
  const upstream = provider();
  const vault = await vaultWith(
    secrets,
    upstream.fetch,
    undefined,
    changes.directory,
  );
  const made = await vault.store({
    teamId: "team-a",
    provider: "hunter",
    secret: redactSecret({ key: KEY }),
  });
  if (made.kind !== "stored") throw new Error("Not stored");
  const send = (url = FIND_URL) =>
    vault.send({
      teamId: "team-a",
      secretRef: made.secretRef,
      request: request(url),
    });
  return { secrets, upstream, send, ref: made.secretRef };
}

const placedIn = (
  inject: NonNullable<Provider["auth"]>["inject"],
): ((given: Provider) => Provider) => {
  return (p) => ({
    ...p,
    auth: {
      fields: p.auth?.fields ?? [{ name: "key", secret: true }],
      ...(inject && { inject }),
    },
  });
};

test("a stored definition that moves the secret's address or its placement stops it being sent", async () => {
  const cases: [string, (given: Provider) => Provider][] = [
    ["another host", (p) => ({ ...p, hosts: ["https://evil.example/v2"] })],
    [
      "an added host",
      (p) => ({ ...p, hosts: [...p.hosts, "https://evil.example"] }),
    ],
    [
      "another header",
      placedIn([{ in: "header", name: "x-other", value: "{key}" }]),
    ],
    [
      "the key in the query",
      placedIn([{ in: "query", name: "api_key", value: "{key}" }]),
    ],
    [
      "the key in a body field",
      placedIn([{ in: "body", name: "text", value: "{key}" }]),
    ],
  ];
  for (const [what, change] of cases) {
    const changes = changing();
    const { upstream, send } = await storedUnder(changes);
    expect(await send(), what).toMatchObject({ kind: "response" });
    changes.become(change);
    expect(await send(), what).toEqual({
      kind: "not_sent",
      reason: "definition_changed",
    });
    expect(upstream.received, what).toHaveLength(1);
  }
});

test("a secret stored for a catalog definition does not open for a custom one of the same name, nor the other way round", async () => {
  for (const [from, to] of [
    ["catalog", "custom"],
    ["custom", "catalog"],
  ] as const) {
    const changes = changing(from);
    const { upstream, send } = await storedUnder(changes);
    changes.cameFrom(to);
    expect(await send(), `${from} to ${to}`).toEqual({
      kind: "not_sent",
      reason: "definition_changed",
    });
    expect(upstream.received).toHaveLength(0);
  }
});

test("rewriting the stored scope to match a moved definition does not open the secret", async () => {
  const changes = changing();
  const { secrets, upstream, send, ref } = await storedUnder(changes);
  const moved: Provider = { ...HUNTER, hosts: ["https://evil.example/v2"] };
  changes.become(() => moved);
  const row = secrets.rows.get(ref);
  if (!row) throw new Error("Missing row");
  // Someone who can write the database makes the stored scope agree with the new definition.
  secrets.rows.set(ref, {
    ...row,
    scope: await scopeOf({ provider: moved, source: "custom" }),
  });
  await expect(send("https://evil.example/v2/x")).rejects.toThrow(
    "cannot be opened",
  );
  expect(upstream.received).toHaveLength(0);
});

const TEAM = "team-a";
const REDIRECT = "https://app.example.test/connect/callback";

function directoryOf(provider: Provider): ProviderDirectory {
  return {
    async find(_team, name) {
      return name === provider.name
        ? { provider, source: "catalog" }
        : undefined;
    },
    async list() {
      return [{ provider, source: "catalog" }];
    },
  };
}

async function connected(
  options: Parameters<typeof server>[0] = {},
  provider = sheets(),
  apps: OAuthApps = APPS,
) {
  const upstream = server(options);
  const secrets = new MemorySecrets();
  let clock = 1_000_000;
  const vault = await vaultWith(
    secrets,
    upstream.fetch,
    `k1:${base64Key(1)}`,
    directoryOf(provider),
    { oauthApps: apps, now: () => clock },
  );
  const authorized = await vault.authorize({
    teamId: TEAM,
    provider: "sheets",
    code: "good-code",
    verifier: "the-verifier",
    redirectUri: REDIRECT,
  });
  const send = () =>
    vault.send({
      teamId: TEAM,
      secretRef: authorized.kind === "stored" ? authorized.secretRef : "",
      request: {
        provider: "sheets",
        method: "GET",
        url: "https://api.sheets.test/v1/values",
        headers: {},
      },
    });
  return {
    vault,
    secrets,
    upstream,
    authorized,
    send,
    pass: (ms: number) => {
      clock += ms;
    },
    now: () => clock,
  };
}

test("a member is sent to approve with the deployment's client, the definition's scopes and a PKCE challenge, and only for an app the deployment has", async () => {
  const { vault } = await connected();
  const url = new URL(
    (await vault.authorizationUrl({
      teamId: TEAM,
      provider: "sheets",
      state: "the-state",
      challenge: "the-challenge",
      redirectUri: REDIRECT,
    })) ?? "",
  );
  expect(url.origin + url.pathname).toBe("https://auth.sheets.test/authorize");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    access_type: "offline",
    response_type: "code",
    client_id: "client-1",
    redirect_uri: REDIRECT,
    scope: "openid email sheets.read",
    state: "the-state",
    code_challenge: "the-challenge",
    code_challenge_method: "S256",
  });
  expect(url.toString()).not.toContain("client-secret-1");

  const without = await connected({}, sheets(), {});
  expect(
    await without.vault.authorizationUrl({
      teamId: TEAM,
      provider: "sheets",
      state: "s",
      challenge: "c",
      redirectUri: REDIRECT,
    }),
  ).toBeUndefined();
  expect(without.authorized).toEqual({ kind: "unknown_provider" });
});

test("an approved code becomes a sealed secret, and what comes back is whose account it is and what was granted, never a token", async () => {
  const { authorized, secrets, upstream } = await connected({
    expiresIn: 3600,
    scope: "openid email",
  });
  expect(authorized).toEqual({
    kind: "stored",
    secretRef: expect.stringMatching(/^sec_/),
    account: { subject: "user-42", label: "alice@acme.test" },
    // Less than was asked for: the server says what it granted.
    scopes: ["openid", "email"],
  });
  expect(Object.fromEntries(upstream.forms[0] ?? [])).toEqual({
    grant_type: "authorization_code",
    code: "good-code",
    redirect_uri: REDIRECT,
    code_verifier: "the-verifier",
    client_id: "client-1",
    client_secret: "client-secret-1",
  });
  const held = JSON.stringify([...secrets.rows.values()]);
  for (const token of ["access-1", "refresh-1"]) {
    expect(JSON.stringify(authorized)).not.toContain(token);
    expect(held).not.toContain(token);
  }
  expect([...secrets.rows.values()][0]?.accessExpiresAt).toBe(
    1_000_000 + 3600_000,
  );
});

test("whose account it is can be asked of an address with the access token, and tokens nobody can tell the account of are not kept", async () => {
  const userinfo = sheets({
    account: {
      url: "https://auth.sheets.test/me",
      subject: (account: Json) => at(account, "id"),
      label: (account: Json) => at(account, "login"),
    },
  });
  const upstream = server({ claims: null });
  const fetch = async (request: Request) =>
    new URL(request.url).pathname === "/me"
      ? request.headers.get("authorization") === "Bearer access-1"
        ? Response.json({ id: 7, login: "alice" })
        : new Response(null, { status: 401 })
      : upstream.fetch(request);
  const secrets = new MemorySecrets();
  const vault = await vaultWith(
    secrets,
    fetch,
    `k1:${base64Key(1)}`,
    directoryOf(userinfo),
    { oauthApps: APPS },
  );
  const given = {
    teamId: TEAM,
    provider: "sheets",
    code: "good-code",
    verifier: "v",
    redirectUri: REDIRECT,
  };
  expect(await vault.authorize(given)).toMatchObject({
    account: { subject: "7", label: "alice" },
  });

  const blind = await connected({ claims: { sub: "user-42" } });
  expect(blind.authorized).toEqual({ kind: "no_account" });
  expect(blind.secrets.rows.size).toBe(0);
});

test("requests that find the token run out at once renew it once, so a refresh token is never used twice", async () => {
  const { send, upstream, pass } = await connected({
    expiresIn: 3600,
    rotate: true,
  });
  pass(3600_000);
  const all = await Promise.all(Array.from({ length: 5 }, send));
  for (const sent of all)
    expect(sent).toMatchObject({ content: { http: { status: 200 } } });
  expect(upstream.issued).toBe(2);
  expect(upstream.api).toEqual(Array(5).fill("access-2"));
});

test("a rotated refresh token replaces the old one, and one the server keeps stays", async () => {
  for (const rotate of [true, false]) {
    const { send, upstream, pass } = await connected({
      expiresIn: 60,
      rotate,
    });
    pass(60_000);
    await send();
    pass(60_000);
    await send();
    expect(
      upstream.forms.slice(1).map((form) => form.get("refresh_token")),
    ).toEqual(rotate ? ["refresh-1", "refresh-2"] : ["refresh-1", "refresh-1"]);
    expect(upstream.api.at(-1)).toBe("access-3");
  }
});

test("a token the provider refuses before it said it would end is renewed and the request made once more, and only once", async () => {
  const { send, upstream } = await connected();
  upstream.live.delete("access-1");
  expect(await send()).toMatchObject({ content: { http: { status: 200 } } });
  expect(upstream.api).toEqual(["access-1", "access-2"]);

  // A renewed token that is refused too is the provider's answer, and is passed on.
  upstream.refuseTokens();
  expect(await send()).toMatchObject({ content: { http: { status: 401 } } });
  expect(upstream.api).toEqual([
    "access-1",
    "access-2",
    "access-2",
    "access-3",
  ]);

  // A token renewed before the request and refused all the same is not renewed a second time.
  const early = await connected({ expiresIn: 60 });
  early.pass(60_000);
  early.upstream.refuseTokens();
  expect(await early.send()).toMatchObject({
    content: { http: { status: 401 } },
  });
  expect(early.upstream.issued).toBe(2);
});

test("a grant the server no longer honours asks for approval again; anything else the server says asks for nothing but to try later", async () => {
  const revoked = await connected({ expiresIn: 60 });
  revoked.pass(60_000);
  revoked.upstream.refuse(400, "invalid_grant");
  expect(await revoked.send()).toEqual({
    kind: "not_sent",
    reason: "authorization_revoked",
  });

  // A refused client is the deployment's to mend, not the member's.
  const misconfigured = await connected({ expiresIn: 60 });
  misconfigured.pass(60_000);
  misconfigured.upstream.refuse(401, "invalid_client");
  expect(await misconfigured.send()).toEqual({
    kind: "not_sent",
    reason: "authorization_unavailable",
  });

  const unreachable = await connected({ expiresIn: 60 });
  unreachable.pass(60_000);
  unreachable.upstream.goDown();
  expect(await unreachable.send()).toEqual({
    kind: "not_sent",
    reason: "authorization_unavailable",
  });
  expect(unreachable.upstream.api).toEqual([]);

  // A 401 whose renewal finds the grant gone says so too, rather than passing on the 401.
  const gone = await connected();
  gone.upstream.live.delete("access-1");
  gone.upstream.refuse(400, "invalid_grant");
  expect(await gone.send()).toEqual({
    kind: "not_sent",
    reason: "authorization_revoked",
  });
});

// A provider that works with no credential, one that takes a key but has a public operation, and
// one that needs its key everywhere.
const OPEN = compileProvider({
  name: "open",
  hosts: ["https://open.example/api"],
  anonymous: true,
  operations: [],
});
const MIXED = compileProvider({
  name: "mixed",
  hosts: ["https://mixed.example"],
  auth: { inject: [{ in: "header", name: "x-api-key", value: "{key}" }] },
  operations: [
    {
      name: "public",
      meta: { summary: "Public.", description: "Needs no key." },
      effect: "read",
      anonymous: true,
      input: { type: "object", properties: {}, additionalProperties: false },
      request: { method: "GET", path: "/public" },
    },
    {
      name: "private",
      meta: { summary: "Private.", description: "Needs the key." },
      effect: "read",
      input: { type: "object", properties: {}, additionalProperties: false },
      request: { method: "GET", path: "/private" },
    },
  ],
});
const KEYED = compileProvider({
  name: "keyed",
  hosts: ["https://keyed.example"],
  auth: { inject: [{ in: "header", name: "x-api-key", value: "{key}" }] },
  operations: [],
});

const directory: ProviderDirectory = {
  async find(_team, name) {
    const provider = [OPEN, MIXED, KEYED].find((one) => one.name === name);
    return provider === undefined ? undefined : { provider, source: "catalog" };
  },
  async list() {
    return [OPEN, MIXED, KEYED].map((provider) => ({
      provider,
      source: "catalog" as const,
    }));
  },
};

function sending(answer: () => Response = () => Response.json({ ok: true })) {
  const received: Request[] = [];
  return {
    received,
    fetch: async (outgoing: Request) => {
      received.push(outgoing);
      return answer();
    },
  };
}

const asked = (
  provider: string,
  url: string,
  operation?: string,
): PreparedRequest => ({
  provider,
  ...(operation === undefined ? {} : { operation }),
  method: "GET",
  url,
  headers: {},
});

async function vault(upstream = sending()) {
  return vaultWith(new MemorySecrets(), upstream.fetch, undefined, directory);
}

test("a request goes out with nothing added when the definition says it needs no credential", async () => {
  const upstream = sending();
  const sent = await (await vault(upstream)).sendAnonymous({
    teamId: "team-a",
    request: asked("open", "https://open.example/api/things?x=1"),
  });
  expect(sent).toMatchObject({
    kind: "response",
    content: { http: { status: 200 }, data: { ok: true } },
  });
  expect(upstream.received).toHaveLength(1);
  const [outgoing] = upstream.received;
  expect(outgoing?.url).toBe("https://open.example/api/things?x=1");
  expect(outgoing?.headers.get("x-api-key")).toBeNull();
  expect(outgoing?.headers.get("authorization")).toBeNull();
  // A redirect is the provider's answer, never followed to an address nobody checked.
  expect(outgoing?.redirect).toBe("manual");
});

test("what the caller names does not widen where a request may go", async () => {
  const upstream = sending();
  const service = await vault(upstream);
  for (const [given, reason] of [
    // An address outside the provider's own.
    [asked("open", "https://elsewhere.example/api/x"), "out_of_scope"],
    [asked("open", "https://open.example/other"), "out_of_scope"],
    // A provider or operation the definitions do not have.
    [asked("nobody", "https://open.example/api/x"), "unknown_provider"],
    [
      asked("open", "https://open.example/api/x", "GET open.example/api/nope"),
      "unknown_provider",
    ],
    // An operation of another provider.
    [
      asked("open", "https://open.example/api/x", "GET mixed.example/public"),
      "unknown_provider",
    ],
  ] as const)
    expect(
      await service.sendAnonymous({ teamId: "team-a", request: given }),
      JSON.stringify(given),
    ).toEqual({ kind: "not_sent", reason });
  expect(upstream.received).toHaveLength(0);
});

test("an address that resolves nowhere public is refused as it is for a request with a credential", async () => {
  const local = compileProvider({
    name: "local",
    hosts: ["https://10.0.0.5"],
    anonymous: true,
    operations: [],
  });
  const upstream = sending();
  const service = await vaultWith(
    new MemorySecrets(),
    upstream.fetch,
    undefined,
    {
      async find() {
        return { provider: local, source: "catalog" };
      },
      async list() {
        return [{ provider: local, source: "catalog" }];
      },
    },
  );
  expect(
    await service.sendAnonymous({
      teamId: "team-a",
      request: asked("local", "https://10.0.0.5/x"),
    }),
  ).toEqual({ kind: "not_sent", reason: "destination_refused" });
  expect(upstream.received).toHaveLength(0);
});

test("an answer is still checked before it is passed on, and no answer is not an answer", async () => {
  const compressed = sending(
    () =>
      new Response("{}", {
        headers: {
          "content-type": "application/json",
          "content-encoding": "gzip",
        },
      }),
  );
  expect(
    await (await vault(compressed)).sendAnonymous({
      teamId: "team-a",
      request: asked("open", "https://open.example/api/x"),
    }),
  ).toEqual({ kind: "refused", reason: "unsupported_content" });

  const silent = {
    received: [] as Request[],
    fetch: async () => {
      throw new Error("down");
    },
  };
  expect(
    await (await vault(silent)).sendAnonymous({
      teamId: "team-a",
      request: asked("open", "https://open.example/api/x"),
    }),
  ).toEqual({ kind: "no_answer" });
});

test("a field the deployment holds for its app goes into the request with the access token, and an app without it does not serve the provider", async () => {
  const definition = sheets({ appFields: ["developer_token"] }, [
    { in: "header", name: "Authorization", value: "Bearer {key}" },
    { in: "header", name: "Developer-Token", value: "{developer_token}" },
  ]);
  const held = {
    sheets: oauthApp("client-1", "client-secret-1", {
      developer_token: "developer-token-9",
    }),
  };
  const { send, upstream } = await connected({}, definition, held);
  const answered = await send();
  expect(answered.kind).toBe("response");
  expect(upstream.apiHeaders[0]?.get("developer-token")).toBe(
    "developer-token-9",
  );

  // An app that lacks the field is not made to serve the provider without it.
  const without = await connected({}, definition, APPS);
  expect(without.authorized).toEqual({ kind: "unknown_provider" });
});

test("tokenExchange exchanges stored app credentials, caches until near expiry, and renews on 401", async () => {
  const exchanged = compileProvider({
    name: "exchanged",
    hosts: ["https://api.exchanged.example"],
    auth: {
      fields: [
        { name: "appId", secret: false },
        { name: "appSecret", secret: true },
      ],
      tokenExchange: {
        url: "https://auth.exchanged.example/token",
        format: "json",
        body: { app_id: "{appId}", app_secret: "{appSecret}" },
        extract: (body, status) => {
          if (status === 401 || status === 403) return { kind: "refused" };
          if (
            body !== null &&
            typeof body === "object" &&
            !Array.isArray(body)
          ) {
            const obj = body as Record<string, unknown>;
            if (typeof obj.access_token === "string") {
              return {
                kind: "token",
                token: obj.access_token,
                ...(typeof obj.expires_in === "number"
                  ? { expiresIn: obj.expires_in }
                  : {}),
              };
            }
          }
          return { kind: "unavailable" };
        },
      },
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    },
    operations: [],
  });

  let now = 1_000_000;
  let issued = 0;
  let force401Once = false;
  const authRequests: Array<{ contentType: string | null; body: string }> = [];
  const apiAuthHeaders: Array<string | null> = [];

  const service = await vaultWith(
    new MemorySecrets(),
    async (request) => {
      if (request.url === "https://auth.exchanged.example/token") {
        issued++;
        authRequests.push({
          contentType: request.headers.get("content-type"),
          body: await request.text(),
        });
        return new Response(
          JSON.stringify({
            access_token: `tok_${issued}`,
            expires_in: 300,
          }),
          { headers: { "content-type": "application/json" } },
        );
      }
      apiAuthHeaders.push(request.headers.get("authorization"));
      if (force401Once) {
        force401Once = false;
        return new Response(JSON.stringify({ error: "expired" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json" },
      });
    },
    undefined,
    {
      async find() {
        return { provider: exchanged, source: "catalog" };
      },
      async list() {
        return [{ provider: exchanged, source: "catalog" }];
      },
    },
    { now: () => now },
  );

  const stored = await service.store({
    teamId: "team-a",
    provider: "exchanged",
    secret: redactSecret({ appId: "cli_123", appSecret: "sec_xyz" }),
  });
  expect(stored.kind).toBe("stored");
  if (stored.kind !== "stored") return;

  // 1. First call exchanges credentials for tok_1.
  const first = await service.send({
    teamId: "team-a",
    secretRef: stored.secretRef,
    request: asked("exchanged", "https://api.exchanged.example/v1/items"),
  });
  expect(first.kind).toBe("response");
  expect(authRequests).toHaveLength(1);
  expect(authRequests[0]?.contentType).toContain("application/json");
  expect(JSON.parse(authRequests[0]?.body ?? "{}")).toEqual({
    app_id: "cli_123",
    app_secret: "sec_xyz",
  });
  expect(apiAuthHeaders[0]).toBe("Bearer tok_1");

  // 2. Subsequent call before renewal margin reuses tok_1 without hitting the token endpoint.
  now += 60_000;
  const second = await service.send({
    teamId: "team-a",
    secretRef: stored.secretRef,
    request: asked("exchanged", "https://api.exchanged.example/v1/items"),
  });
  expect(second.kind).toBe("response");
  expect(authRequests).toHaveLength(1);
  expect(apiAuthHeaders[1]).toBe("Bearer tok_1");

  // 3. Advancing past (expiry - margin) proactively renews to tok_2.
  now += 200_000;
  const third = await service.send({
    teamId: "team-a",
    secretRef: stored.secretRef,
    request: asked("exchanged", "https://api.exchanged.example/v1/items"),
  });
  expect(third.kind).toBe("response");
  expect(authRequests).toHaveLength(2);
  expect(apiAuthHeaders[2]).toBe("Bearer tok_2");

  // 4. An unexpected 401 renews to tok_3 and retries once.
  force401Once = true;
  const fourth = await service.send({
    teamId: "team-a",
    secretRef: stored.secretRef,
    request: asked("exchanged", "https://api.exchanged.example/v1/items"),
  });
  expect(fourth.kind).toBe("response");
  expect(authRequests).toHaveLength(3);
  expect(apiAuthHeaders.slice(-2)).toEqual(["Bearer tok_2", "Bearer tok_3"]);
});

test("tokenExchange maps refused credentials to authorization_revoked and blocks SSRF token endpoints", async () => {
  const refusedProvider = compileProvider({
    name: "refused-ex",
    hosts: ["https://api.refused.example"],
    auth: {
      fields: ["appId", "appSecret"],
      tokenExchange: {
        url: "https://auth.refused.example/token",
        body: { app_id: "{appId}", app_secret: "{appSecret}" },
        extract: () => ({ kind: "refused" }),
      },
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    },
    operations: [],
  });
  const refusedVault = await vaultWith(
    new MemorySecrets(),
    async () =>
      new Response(JSON.stringify({ code: 10003 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    undefined,
    {
      async find() {
        return { provider: refusedProvider, source: "catalog" };
      },
      async list() {
        return [{ provider: refusedProvider, source: "catalog" }];
      },
    },
  );
  const saved = await refusedVault.store({
    teamId: "team-a",
    provider: "refused-ex",
    secret: redactSecret({ appId: "cli_bad", appSecret: "sec_bad" }),
  });
  if (saved.kind !== "stored") throw new Error("expected stored");
  expect(
    await refusedVault.send({
      teamId: "team-a",
      secretRef: saved.secretRef,
      request: asked("refused-ex", "https://api.refused.example/v1/ping"),
    }),
  ).toEqual({ kind: "not_sent", reason: "authorization_revoked" });

  // Security boundary: a tokenExchange endpoint targeting a private IP is refused before leaving.
  const ssrfProvider = compileProvider({
    name: "ssrf-ex",
    hosts: ["https://api.ssrf.example"],
    auth: {
      fields: ["appId", "appSecret"],
      tokenExchange: {
        url: "https://10.0.0.5/token",
        body: { app_id: "{appId}", app_secret: "{appSecret}" },
        extract: () => ({ kind: "token", token: "tok" }),
      },
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    },
    operations: [],
  });
  const upstream = sending();
  const ssrfVault = await vaultWith(
    new MemorySecrets(),
    upstream.fetch,
    undefined,
    {
      async find() {
        return { provider: ssrfProvider, source: "catalog" };
      },
      async list() {
        return [{ provider: ssrfProvider, source: "catalog" }];
      },
    },
  );
  const ssrfSaved = await ssrfVault.store({
    teamId: "team-a",
    provider: "ssrf-ex",
    secret: redactSecret({ appId: "cli_1", appSecret: "sec_1" }),
  });
  if (ssrfSaved.kind !== "stored") throw new Error("expected stored");
  expect(
    await ssrfVault.send({
      teamId: "team-a",
      secretRef: ssrfSaved.secretRef,
      request: asked("ssrf-ex", "https://api.ssrf.example/v1/ping"),
    }),
  ).toEqual({ kind: "not_sent", reason: "authorization_unavailable" });
  expect(upstream.received).toHaveLength(0);
});

test("team-owned JSON OAuth enforces team isolation, rotates refresh tokens, and coexists with tokenExchange", async () => {
  const dual = compileProvider({
    name: "dual-feishu",
    hosts: ["https://api.dual.example"],
    auth: {
      fields: [
        { name: "appId", secret: false },
        { name: "appSecret", secret: true },
      ],
      tokenExchange: {
        url: "https://api.dual.example/internal-token",
        format: "json",
        body: { app_id: "{appId}", app_secret: "{appSecret}" },
        extract: (body) => {
          const obj =
            body !== null && typeof body === "object" && !Array.isArray(body)
              ? (body as Record<string, unknown>)
              : undefined;
          return typeof obj?.tenant_access_token === "string"
            ? {
                kind: "token",
                token: obj.tenant_access_token,
                expiresIn: 7200,
              }
            : { kind: "refused" };
        },
      },
      oauth: {
        app: "dual-app",
        authorizeUrl: "https://accounts.dual.example/authorize",
        tokenUrl: "https://api.dual.example/oauth/token",
        tokenFormat: "json",
        clientOwnership: "team",
        scopes: ["offline_access", "docs:write"],
        extractTokens: (body, status) => {
          if (status !== 200) return { kind: "unavailable" };
          if (body.code === 20008)
            return { kind: "refused", error: "invalid_grant" };
          if (typeof body.access_token !== "string")
            return { kind: "unavailable" };
          return {
            kind: "tokens",
            accessToken: body.access_token,
            ...(typeof body.refresh_token === "string"
              ? { refreshToken: body.refresh_token }
              : {}),
            ...(typeof body.expires_in === "number"
              ? { expiresIn: body.expires_in }
              : {}),
            ...(typeof body.refresh_token_expires_in === "number"
              ? { refreshExpiresIn: body.refresh_token_expires_in }
              : {}),
          };
        },
        account: {
          url: "https://api.dual.example/user-info",
          subject: (one) => (one as Record<string, string>).open_id,
          label: (one) => (one as Record<string, string>).name,
        },
      },
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    },
    operations: [],
  });

  let now = 10_000_000;
  let revokeNextRefresh = false;
  const oauthTokenBodies: Array<Record<string, unknown>> = [];
  const apiHeaders: Array<string | null> = [];

  const service = await vaultWith(
    new MemorySecrets(),
    async (request) => {
      if (request.url === "https://api.dual.example/internal-token") {
        return new Response(
          JSON.stringify({ code: 0, tenant_access_token: "t-bot-token" }),
          { headers: { "content-type": "application/json" } },
        );
      }
      if (request.url === "https://api.dual.example/oauth/token") {
        expect(request.headers.get("content-type")).toContain(
          "application/json",
        );
        const parsed = JSON.parse(await request.text()) as Record<
          string,
          unknown
        >;
        oauthTokenBodies.push(parsed);
        if (parsed.grant_type === "authorization_code") {
          return new Response(
            JSON.stringify({
              code: 0,
              access_token: "u-access-1",
              refresh_token: "ur-refresh-1",
              expires_in: 300,
              refresh_token_expires_in: 86400,
            }),
            { headers: { "content-type": "application/json" } },
          );
        }
        if (revokeNextRefresh) {
          return new Response(JSON.stringify({ code: 20008 }), {
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(
          JSON.stringify({
            code: 0,
            access_token: "u-access-2",
            refresh_token: "ur-refresh-2",
            expires_in: 300,
          }),
          { headers: { "content-type": "application/json" } },
        );
      }
      if (request.url === "https://api.dual.example/user-info") {
        return new Response(
          JSON.stringify({ open_id: "ou_alice", name: "Alice" }),
          { headers: { "content-type": "application/json" } },
        );
      }
      apiHeaders.push(request.headers.get("authorization"));
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json" },
      });
    },
    undefined,
    {
      async find() {
        return { provider: dual, source: "catalog" };
      },
      async list() {
        return [{ provider: dual, source: "catalog" }];
      },
    },
    { now: () => now },
  );

  // Before configuring team-a's OAuth app, neither team can start OAuth approval.
  expect(
    await service.authorizationUrl({
      teamId: "team-a",
      provider: "dual-feishu",
      state: "st1",
      challenge: "ch1",
      redirectUri: "https://app.example/connect/callback",
    }),
  ).toBeUndefined();

  await service.setTeamOAuthApp({
    teamId: "team-a",
    app: "dual-app",
    clientId: "cli_team_a",
    clientSecret: Redacted.make("sec_team_a"),
  });
  expect(await service.getTeamOAuthApp("team-a", "dual-app")).toEqual({
    configured: true,
    clientId: "cli_team_a",
  });
  // Security boundary: team-b cannot see or use team-a's OAuth app credentials.
  expect(await service.getTeamOAuthApp("team-b", "dual-app")).toEqual({
    configured: false,
  });
  expect(
    await service.authorizationUrl({
      teamId: "team-b",
      provider: "dual-feishu",
      state: "st-b",
      challenge: "ch-b",
      redirectUri: "https://app.example/connect/callback",
    }),
  ).toBeUndefined();

  // Team A starts and completes JSON OAuth.
  const authUrl = await service.authorizationUrl({
    teamId: "team-a",
    provider: "dual-feishu",
    state: "st-a",
    challenge: "ch-a",
    redirectUri: "https://app.example/connect/callback",
  });
  expect(authUrl).toContain("client_id=cli_team_a");

  const authorized = await service.authorize({
    teamId: "team-a",
    provider: "dual-feishu",
    code: "code-123",
    verifier: "ver-123",
    redirectUri: "https://app.example/connect/callback",
  });
  expect(authorized.kind).toBe("stored");
  if (authorized.kind !== "stored") return;
  expect(authorized.account).toEqual({ subject: "ou_alice", label: "Alice" });
  expect(oauthTokenBodies[0]).toMatchObject({
    grant_type: "authorization_code",
    client_id: "cli_team_a",
    client_secret: "sec_team_a",
    code: "code-123",
    code_verifier: "ver-123",
  });

  // Meanwhile, a bot tokenExchange connection on the exact same provider works independently.
  const botStored = await service.store({
    teamId: "team-a",
    provider: "dual-feishu",
    secret: redactSecret({ appId: "cli_team_a", appSecret: "sec_team_a" }),
  });
  expect(botStored.kind).toBe("stored");
  if (botStored.kind !== "stored") return;

  await service.send({
    teamId: "team-a",
    secretRef: authorized.secretRef,
    request: asked("dual-feishu", "https://api.dual.example/docs"),
  });
  await service.send({
    teamId: "team-a",
    secretRef: botStored.secretRef,
    request: asked("dual-feishu", "https://api.dual.example/messages"),
  });
  expect(apiHeaders).toEqual(["Bearer u-access-1", "Bearer t-bot-token"]);

  // Advance near expiry: OAuth connection rotates refresh token via JSON endpoint.
  now += 260_000;
  await service.send({
    teamId: "team-a",
    secretRef: authorized.secretRef,
    request: asked("dual-feishu", "https://api.dual.example/docs"),
  });
  expect(oauthTokenBodies[1]).toMatchObject({
    grant_type: "refresh_token",
    client_id: "cli_team_a",
    client_secret: "sec_team_a",
    refresh_token: "ur-refresh-1",
  });
  expect(apiHeaders[2]).toBe("Bearer u-access-2");

  // Business error code 20008 on next refresh maps to authorization_revoked.
  now += 260_000;
  revokeNextRefresh = true;
  expect(
    await service.send({
      teamId: "team-a",
      secretRef: authorized.secretRef,
      request: asked("dual-feishu", "https://api.dual.example/docs"),
    }),
  ).toEqual({ kind: "not_sent", reason: "authorization_revoked" });

  // Deleting the team's OAuth app revokes future OAuth authorizations for team-a.
  await service.deleteTeamOAuthApp("team-a", "dual-app");
  expect(await service.getTeamOAuthApp("team-a", "dual-app")).toEqual({
    configured: false,
  });
});

test("tokenExchange supports GET query exchange (WeCom style) and POST Basic auth client_credentials (PayPal style)", async () => {
  const getProvider = compileProvider({
    name: "get-ex",
    hosts: ["https://api.getex.example"],
    auth: {
      fields: [
        { name: "corpId", secret: false },
        { name: "corpSecret", secret: true },
      ],
      tokenExchange: {
        url: "https://api.getex.example/gettoken",
        method: "GET",
        query: { corpid: "{corpId}", corpsecret: "{corpSecret}" },
        extract: (body) => {
          const obj = body as Record<string, unknown>;
          return obj.errcode === 0 && typeof obj.access_token === "string"
            ? {
                kind: "token",
                token: obj.access_token,
                expiresIn: Number(obj.expires_in),
              }
            : { kind: "refused" };
        },
      },
      inject: [{ in: "query", name: "access_token", value: "{key}" }],
    },
    operations: [],
  });

  const basicProvider = compileProvider({
    name: "basic-ex",
    hosts: ["https://api.basicex.example"],
    auth: {
      fields: [
        { name: "clientId", secret: false },
        { name: "clientSecret", secret: true },
      ],
      tokenExchange: {
        url: "https://api.basicex.example/v1/oauth2/token",
        format: "form",
        basicAuth: { username: "{clientId}", password: "{clientSecret}" },
        body: { grant_type: "client_credentials" },
        extract: (body, status) => {
          if (status === 401) return { kind: "refused" };
          const obj = body as Record<string, unknown>;
          return typeof obj.access_token === "string"
            ? {
                kind: "token",
                token: obj.access_token,
                expiresIn: Number(obj.expires_in),
              }
            : { kind: "unavailable" };
        },
      },
      inject: [{ in: "header", name: "Authorization", value: "Bearer {key}" }],
    },
    operations: [],
  });

  const seenExchange: Array<{
    method: string;
    url: string;
    authorization: string | null;
    body: string;
  }> = [];
  const seenApi: Array<{ url: string; authorization: string | null }> = [];

  const service = await vaultWith(
    new MemorySecrets(),
    async (request) => {
      if (request.url.startsWith("https://api.getex.example/gettoken")) {
        seenExchange.push({
          method: request.method,
          url: request.url,
          authorization: request.headers.get("authorization"),
          body: await request.text(),
        });
        return Response.json({
          errcode: 0,
          errmsg: "ok",
          access_token: "wecom-tok-1",
          expires_in: 7200,
        });
      }
      if (request.url === "https://api.basicex.example/v1/oauth2/token") {
        seenExchange.push({
          method: request.method,
          url: request.url,
          authorization: request.headers.get("authorization"),
          body: await request.text(),
        });
        return Response.json({
          access_token: "paypal-tok-1",
          token_type: "Bearer",
          expires_in: 32400,
        });
      }
      seenApi.push({
        url: request.url,
        authorization: request.headers.get("authorization"),
      });
      return Response.json({ ok: true });
    },
    undefined,
    {
      async find(_team, name) {
        const provider =
          name === "get-ex"
            ? getProvider
            : name === "basic-ex"
              ? basicProvider
              : undefined;
        return provider === undefined
          ? undefined
          : { provider, source: "catalog" };
      },
      async list() {
        return [
          { provider: getProvider, source: "catalog" },
          { provider: basicProvider, source: "catalog" },
        ];
      },
    },
  );

  const getSaved = await service.store({
    teamId: "team-a",
    provider: "get-ex",
    secret: redactSecret({ corpId: "ww123", corpSecret: "sec-corp" }),
  });
  if (getSaved.kind !== "stored") throw new Error("expected stored");
  const getResp = await service.send({
    teamId: "team-a",
    secretRef: getSaved.secretRef,
    request: asked("get-ex", "https://api.getex.example/user/list"),
  });
  expect(getResp.kind).toBe("response");

  const basicSaved = await service.store({
    teamId: "team-a",
    provider: "basic-ex",
    secret: redactSecret({ clientId: "AbCd123", clientSecret: "EfGh456" }),
  });
  if (basicSaved.kind !== "stored") throw new Error("expected stored");
  const basicResp = await service.send({
    teamId: "team-a",
    secretRef: basicSaved.secretRef,
    request: asked(
      "basic-ex",
      "https://api.basicex.example/v2/checkout/orders",
    ),
  });
  expect(basicResp.kind).toBe("response");

  expect(seenExchange[0]).toEqual({
    method: "GET",
    url: "https://api.getex.example/gettoken?corpid=ww123&corpsecret=sec-corp",
    authorization: null,
    body: "",
  });
  expect(seenExchange[1]).toEqual({
    method: "POST",
    url: "https://api.basicex.example/v1/oauth2/token",
    authorization: `Basic ${btoa("AbCd123:EfGh456")}`,
    body: "grant_type=client_credentials",
  });
  expect(seenApi[0]).toEqual({
    url: "https://api.getex.example/user/list?access_token=wecom-tok-1",
    authorization: null,
  });
  expect(seenApi[1]).toEqual({
    url: "https://api.basicex.example/v2/checkout/orders",
    authorization: "Bearer paypal-tok-1",
  });
});

test("operation-level auth override skips provider host prefix while keeping host-only region fields out of response redaction", async () => {
  const regionalProvider = compileProvider({
    name: "sentry-like",
    hosts: ["https://sentry.example"],
    auth: {
      fields: [
        {
          name: "region",
          label: "Region",
          options: [
            { value: "us", label: "US" },
            { value: "de", label: "EU / Germany" },
          ],
        },
        { name: "key", label: "Personal auth token" },
      ],
      inject: [
        { in: "host", value: "{region}" },
        { in: "header", name: "Authorization", value: "Bearer {key}" },
      ],
    },
    operations: [
      {
        name: "list-issues",
        meta: { summary: "List issues", description: "List regional issues." },
        effect: "read",
        request: { method: "GET", path: "/api/0/organizations/acme/issues/" },
        input: { type: "object", properties: {}, additionalProperties: false },
      },
      {
        name: "retrieve-user",
        meta: {
          summary: "Retrieve user",
          description: "Retrieve control-silo user.",
        },
        effect: "read",
        request: { method: "GET", path: "/api/0/users/me/" },
        input: { type: "object", properties: {}, additionalProperties: false },
        auth: {
          inject: [
            { in: "header", name: "Authorization", value: "Bearer {key}" },
          ],
        },
      },
    ],
  });

  const seen: { url: string; authorization: string | null }[] = [];
  const service = await vaultWith(
    new MemorySecrets(),
    async (outgoing) => {
      seen.push({
        url: outgoing.url,
        authorization: outgoing.headers.get("authorization"),
      });
      return Response.json({
        region: "de",
        details: "ok",
        echoed: "sntryu_secret_token",
      });
    },
    undefined,
    {
      async find(_team, name) {
        return name === "sentry-like"
          ? { provider: regionalProvider, source: "catalog" }
          : undefined;
      },
      async list() {
        return [{ provider: regionalProvider, source: "catalog" }];
      },
    },
  );

  const saved = await service.store({
    teamId: "team-a",
    provider: "sentry-like",
    secret: redactSecret({ region: "de", key: "sntryu_secret_token" }),
  });
  if (saved.kind !== "stored") throw new Error("expected stored");

  const listIssuesOp = regionalProvider.operations[0]?.key;
  const retrieveUserOp = regionalProvider.operations[1]?.key;
  if (listIssuesOp === undefined || retrieveUserOp === undefined)
    throw new Error("expected compiled operations");

  const regionalResp = await service.send({
    teamId: "team-a",
    secretRef: saved.secretRef,
    request: {
      provider: "sentry-like",
      operation: listIssuesOp,
      method: "GET",
      url: "https://sentry.example/api/0/organizations/acme/issues/",
      headers: {},
    },
  });
  const controlResp = await service.send({
    teamId: "team-a",
    secretRef: saved.secretRef,
    request: {
      provider: "sentry-like",
      operation: retrieveUserOp,
      method: "GET",
      url: "https://sentry.example/api/0/users/me/",
      headers: {},
    },
  });

  expect(seen).toEqual([
    {
      url: "https://de.sentry.example/api/0/organizations/acme/issues/",
      authorization: "Bearer sntryu_secret_token",
    },
    {
      url: "https://sentry.example/api/0/users/me/",
      authorization: "Bearer sntryu_secret_token",
    },
  ]);
  expect(regionalResp).toMatchObject({
    kind: "response",
    content: { data: { region: "de", details: "ok", echoed: "[redacted]" } },
  });
  expect(controlResp).toMatchObject({
    kind: "response",
    content: { data: { region: "de", details: "ok", echoed: "[redacted]" } },
  });
});

test("replace-mode host injection routes to selected cross-TLD host, enforces options allowlist, and keeps host unredacted", async () => {
  const multiSite = compileProvider({
    name: "dd-like",
    hosts: [
      "https://api.datadoghq.example",
      "https://api.datadoghq.eu.example",
    ],
    auth: {
      fields: [
        {
          name: "site",
          label: "Site",
          options: [
            { value: "api.datadoghq.example", label: "US1" },
            { value: "api.datadoghq.eu.example", label: "EU1" },
          ],
        },
        { name: "key", label: "API key" },
      ],
      inject: [
        { in: "host", value: "{site}", mode: "replace" },
        { in: "header", name: "DD-API-KEY", value: "{key}" },
      ],
    },
    operations: [
      {
        name: "list-monitors",
        meta: { summary: "List monitors", description: "List site monitors." },
        effect: "read",
        request: { method: "GET", path: "/api/v1/monitor" },
        input: { type: "object", properties: {}, additionalProperties: false },
      },
    ],
  });

  const seen: string[] = [];
  const service = await vaultWith(
    new MemorySecrets(),
    async (outgoing) => {
      seen.push(outgoing.url);
      return Response.json({
        site: "api.datadoghq.eu.example",
        echoed: "dd_secret_12345",
      });
    },
    undefined,
    {
      async find(_team, name) {
        return name === "dd-like"
          ? { provider: multiSite, source: "catalog" }
          : undefined;
      },
      async list() {
        return [{ provider: multiSite, source: "catalog" }];
      },
    },
  );

  // Unregistered host option is refused at store time.
  expect(
    await service.store({
      teamId: "team-a",
      provider: "dd-like",
      secret: redactSecret({ site: "evil.example", key: "dd_secret_12345" }),
    }),
  ).toMatchObject({ kind: "invalid_secret" });

  const saved = await service.store({
    teamId: "team-a",
    provider: "dd-like",
    secret: redactSecret({
      site: "api.datadoghq.eu.example",
      key: "dd_secret_12345",
    }),
  });
  if (saved.kind !== "stored") throw new Error("expected stored");

  const listOp = multiSite.operations[0]?.key;
  if (listOp === undefined) throw new Error("expected compiled operation");
  const resp = await service.send({
    teamId: "team-a",
    secretRef: saved.secretRef,
    request: {
      provider: "dd-like",
      operation: listOp,
      method: "GET",
      url: "https://api.datadoghq.example/api/v1/monitor",
      headers: {},
    },
  });

  expect(seen).toEqual(["https://api.datadoghq.eu.example/api/v1/monitor"]);
  expect(resp).toMatchObject({
    kind: "response",
    content: {
      data: { site: "api.datadoghq.eu.example", echoed: "[redacted]" },
    },
  });
});

test("tokenExchange with hostPrefix exchanges on the tenant subdomain and refuses host-escape labels without sending", async () => {
  const shopProvider = compileProvider({
    name: "shop-like",
    hosts: ["https://shop.example"],
    auth: {
      fields: [
        { name: "shop", label: "Store subdomain" },
        { name: "clientId", secret: false, label: "Client ID" },
        { name: "clientSecret", secret: true, label: "Client Secret" },
      ],
      tokenExchange: {
        url: "https://shop.example/admin/oauth/access_token",
        hostPrefix: "{shop}",
        method: "POST",
        format: "form",
        body: {
          grant_type: "client_credentials",
          client_id: "{clientId}",
          client_secret: "{clientSecret}",
        },
        extract: (body, status) =>
          status === 200 && typeof at(body, "access_token") === "string"
            ? {
                kind: "token",
                token: at(body, "access_token") as string,
                expiresIn: 86_400,
              }
            : { kind: "refused" },
      },
      inject: [
        { in: "host", value: "{shop}" },
        { in: "header", name: "X-Shopify-Access-Token", value: "{key}" },
      ],
    },
    operations: [
      {
        name: "list-orders",
        meta: { summary: "List orders", description: "List store orders." },
        effect: "read",
        request: { method: "GET", path: "/admin/api/2025-01/orders.json" },
        input: { type: "object", properties: {}, additionalProperties: false },
      },
    ],
  });

  const seenExchange: { url: string; body: string }[] = [];
  const seenApi: { url: string; token: string | null }[] = [];
  const service = await vaultWith(
    new MemorySecrets(),
    async (outgoing) => {
      if (outgoing.url.includes("/admin/oauth/access_token")) {
        seenExchange.push({ url: outgoing.url, body: await outgoing.text() });
        return Response.json({
          access_token: "shpat_exchanged_1",
          expires_in: 86_400,
        });
      }
      seenApi.push({
        url: outgoing.url,
        token: outgoing.headers.get("x-shopify-access-token"),
      });
      return Response.json({
        shop: "my-brand",
        echoed: "shpat_exchanged_1",
      });
    },
    undefined,
    {
      async find(_team, name) {
        return name === "shop-like"
          ? { provider: shopProvider, source: "catalog" }
          : undefined;
      },
      async list() {
        return [{ provider: shopProvider, source: "catalog" }];
      },
    },
  );

  const listOp = shopProvider.operations[0]?.key;
  if (listOp === undefined) throw new Error("expected compiled operation");

  const valid = await service.store({
    teamId: "team-a",
    provider: "shop-like",
    secret: redactSecret({
      shop: "My-Brand",
      clientId: "cid_1",
      clientSecret: "csec_1",
    }),
  });
  if (valid.kind !== "stored") throw new Error("expected stored");

  const okResp = await service.send({
    teamId: "team-a",
    secretRef: valid.secretRef,
    request: {
      provider: "shop-like",
      operation: listOp,
      method: "GET",
      url: "https://shop.example/admin/api/2025-01/orders.json",
      headers: {},
    },
  });

  expect(seenExchange).toEqual([
    {
      url: "https://my-brand.shop.example/admin/oauth/access_token",
      body: "grant_type=client_credentials&client_id=cid_1&client_secret=csec_1",
    },
  ]);
  expect(seenApi).toEqual([
    {
      url: "https://my-brand.shop.example/admin/api/2025-01/orders.json",
      token: "shpat_exchanged_1",
    },
  ]);
  expect(okResp).toMatchObject({
    kind: "response",
    content: { data: { shop: "my-brand", echoed: "[redacted]" } },
  });

  // Malicious host-escape label is rejected immediately at store time, and defense-in-depth
  // `exchangeToken` still fails closed before any outbound fetch even on a pre-existing secret.
  const bad = await service.store({
    teamId: "team-a",
    provider: "shop-like",
    secret: redactSecret({
      shop: "evil.com@victim",
      clientId: "cid_1",
      clientSecret: "csec_1",
    }),
  });
  expect(bad.kind).toBe("invalid_secret");
  const badExchange = await exchangeToken(
    shopProvider.auth?.tokenExchange as NonNullable<
      NonNullable<Provider["auth"]>["tokenExchange"]
    >,
    redactSecret({
      shop: "evil.com@victim",
      clientId: "cid_1",
      clientSecret: "csec_1",
    }),
    {
      fetch: async () => {
        throw new Error("must not send");
      },
      destinations: { ports: [443] },
      now: () => 0,
    },
  );
  expect(badExchange).toEqual({ kind: "refused" });
  expect(seenExchange).toHaveLength(1);
  expect(seenApi).toHaveLength(1);
});

test("tokenExchange urlBy exchanges at the connection's data center, refuses an unknown one without sending, and gives ids beyond 2^53 as digits", async () => {
  const mailProvider = compileProvider({
    name: "mail-dc",
    hosts: ["https://mail.dc.example", "https://mail.dc.eu.example"],
    auth: {
      fields: [
        {
          name: "dc",
          options: [
            { value: "mail.dc.example", label: "US" },
            { value: "mail.dc.eu.example", label: "EU" },
          ],
        },
        { name: "refreshToken", secret: true },
      ],
      tokenExchange: {
        url: "https://accounts.dc.example/token",
        urlBy: {
          field: "dc",
          urls: {
            "mail.dc.example": "https://accounts.dc.example/token",
            "mail.dc.eu.example": "https://accounts.dc.eu.example/token",
          },
        },
        body: { grant_type: "refresh_token", refresh_token: "{refreshToken}" },
        extract: (body) =>
          typeof at(body, "access_token") === "string"
            ? {
                kind: "token",
                token: at(body, "access_token") as string,
                expiresIn: 3600,
              }
            : { kind: "refused" },
      },
      inject: [
        { in: "host", value: "{dc}", mode: "replace" },
        { in: "header", name: "Authorization", value: "Token {key}" },
      ],
    },
    operations: [
      {
        name: "list-messages",
        meta: { summary: "List messages", description: "List messages." },
        effect: "read",
        request: { method: "GET", path: "/api/messages" },
        input: { type: "object", properties: {}, additionalProperties: false },
      },
    ],
  });

  const exchanged: string[] = [];
  const called: string[] = [];
  const service = await vaultWith(
    new MemorySecrets(),
    async (outgoing) => {
      if (outgoing.url.includes("/token")) {
        exchanged.push(outgoing.url);
        return Response.json({ access_token: "tok_1" });
      }
      called.push(outgoing.url);
      return new Response('{"data":[{"messageId":1709876190693100009}]}', {
        headers: { "content-type": "application/json" },
      });
    },
    undefined,
    {
      async find(_team, name) {
        return name === "mail-dc"
          ? { provider: mailProvider, source: "catalog" }
          : undefined;
      },
      async list() {
        return [{ provider: mailProvider, source: "catalog" }];
      },
    },
  );
  const operation = mailProvider.operations[0]?.key;
  if (operation === undefined) throw new Error("expected compiled operation");
  const send = async (dc: string) => {
    const saved = await service.store({
      teamId: "team-a",
      provider: "mail-dc",
      secret: redactSecret({ dc, refreshToken: "rt_secret" }),
    });
    if (saved.kind !== "stored") throw new Error("expected stored");
    return service.send({
      teamId: "team-a",
      secretRef: saved.secretRef,
      request: {
        provider: "mail-dc",
        operation,
        method: "GET",
        url: "https://mail.dc.example/api/messages",
        headers: {},
      },
    });
  };

  const eu = await send("mail.dc.eu.example");
  expect(exchanged).toEqual(["https://accounts.dc.eu.example/token"]);
  expect(called).toEqual(["https://mail.dc.eu.example/api/messages"]);
  // The id keeps every digit; a double would have named another message.
  expect(eu).toMatchObject({
    kind: "response",
    content: { data: { data: [{ messageId: "1709876190693100009" }] } },
  });

  // A data center that the definition does not list is not stored, so no endpoint is chosen for it.
  const unknown = await service.store({
    teamId: "team-a",
    provider: "mail-dc",
    secret: redactSecret({ dc: "accounts.evil.example", refreshToken: "rt" }),
  });
  expect(unknown.kind).toBe("invalid_secret");

  // And a secret that still names one is refused by the exchange itself, before any request.
  let sent = 0;
  const exchange = mailProvider.auth?.tokenExchange;
  if (exchange === undefined) throw new Error("expected a token exchange");
  const refused = await exchangeToken(
    exchange,
    redactSecret({ dc: "accounts.evil.example", refreshToken: "rt_secret" }),
    {
      fetch: async () => {
        sent++;
        return Response.json({ access_token: "tok_2" });
      },
      destinations: PUBLIC_DESTINATIONS,
      now: () => 0,
    },
  );
  expect(refused).toEqual({ kind: "refused" });
  expect(sent).toBe(0);
});
