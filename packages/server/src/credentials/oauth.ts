import type { Json, ProviderAuth } from "@duang-ai/engine/definition";
import { Redacted } from "effect";
import {
  checkDestination,
  type DestinationPolicy,
} from "../providers/destination";

/** A deployment's registration with an authorization server. Only the credential service holds one. */
export interface OAuthApp {
  readonly clientId: string;
  readonly clientSecret: Redacted.Redacted<string>;
  /** What else the deployment holds for the app, by the name a definition's `appFields` gives. */
  readonly fields: Readonly<Record<string, Redacted.Redacted<string>>>;
}

export const oauthApp = (
  clientId: string,
  clientSecret: string,
  fields: Readonly<Record<string, string>> = {},
): OAuthApp => ({
  clientId,
  clientSecret: Redacted.make(clientSecret),
  fields: Object.fromEntries(
    Object.entries(fields).map(([name, value]) => [name, Redacted.make(value)]),
  ),
});

/** The deployment's apps, by the name a definition's `oauth.app` gives. */
export type OAuthApps = Readonly<Record<string, OAuthApp>>;

export type OAuthSettings = NonNullable<ProviderAuth["oauth"]>;

/** The deployment's app for a provider's OAuth, when it has one and every field the provider's requests carry. */
export function appFor(
  apps: OAuthApps,
  oauth: OAuthSettings,
): OAuthApp | undefined {
  const app = Object.hasOwn(apps, oauth.app) ? apps[oauth.app] : undefined;
  return app !== undefined &&
    oauth.appFields.every((name) => Object.hasOwn(app.fields, name))
    ? app
    : undefined;
}

/** How long the authorization server is waited for; a refresh holds the secret's lock for this long at most. */
export const OAUTH_TIMEOUT_MS = 10_000;
// A token answer is a few small fields; anything this large is not one.
const ANSWER_LIMIT = 64 * 1024;
// What a person recognises an account by, and what tells two apart, are short.
const ACCOUNT_PART_LIMIT = 256;

export interface Tokens {
  readonly access: string;
  readonly refresh?: string;
  /** When the access token stops working, when the server said. */
  readonly accessExpiresAt?: number;
  /** When the refresh token stops working, when the server said; Google says so of an app in testing. */
  readonly refreshExpiresAt?: number;
  /** What was granted, when the server said; it may be less than was asked for. */
  readonly scopes?: readonly string[];
  readonly idToken?: string;
}

export type TokenAnswer =
  | { readonly kind: "tokens"; readonly tokens: Tokens }
  /** The server refused the grant, with the OAuth error it gave, such as `invalid_grant`. */
  | { readonly kind: "refused"; readonly error: string }
  /** No usable answer: unreachable, refused by the destination policy, or not a token answer. */
  | { readonly kind: "unavailable" };

export interface OAuthTransport {
  readonly fetch: (request: Request) => Promise<Response>;
  readonly destinations: DestinationPolicy;
  readonly now: () => number;
}

/** Where a person is sent to approve. Everything comes from the definition and the deployment's app. */
export function authorizationUrl(
  oauth: OAuthSettings,
  app: OAuthApp,
  given: {
    readonly state: string;
    readonly challenge: string;
    readonly redirectUri: string;
  },
): string {
  const url = new URL(oauth.authorizeUrl);
  // The definition's parameters first, so none of the protocol's own can be replaced by them; the
  // compiler refuses those names as well.
  for (const [name, value] of Object.entries(oauth.authorizeParams))
    url.searchParams.set(name, value);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", app.clientId);
  url.searchParams.set("redirect_uri", given.redirectUri);
  if (oauth.scopes.length > 0)
    url.searchParams.set("scope", oauth.scopes.join(oauth.scopeSeparator));
  url.searchParams.set("state", given.state);
  if (oauth.pkce) {
    url.searchParams.set("code_challenge", given.challenge);
    url.searchParams.set("code_challenge_method", "S256");
  }
  return url.toString();
}

/** Asks the token URL for tokens with a grant: a code that was approved, or a refresh token. */
export async function requestTokens(
  oauth: OAuthSettings,
  app: OAuthApp,
  grant: Readonly<Record<string, string>>,
  transport: OAuthTransport,
): Promise<TokenAnswer> {
  const endpoint =
    grant.grant_type === "refresh_token" && oauth.refreshUrl !== undefined
      ? oauth.refreshUrl
      : oauth.tokenUrl;
  if (checkDestination(endpoint, transport.destinations).kind === "refused")
    return { kind: "unavailable" };
  const payload: Record<string, string> = { ...grant };
  const headers = new Headers({
    accept: "application/json",
  });
  const clientSecret = Redacted.value(app.clientSecret);
  if (oauth.clientAuth === "basic")
    // RFC 6749 2.3.1: each part is form-encoded before the pair is, so a colon in either survives.
    headers.set(
      "authorization",
      `Basic ${btoa(`${formEncode(app.clientId)}:${formEncode(clientSecret)}`)}`,
    );
  else {
    payload.client_id = app.clientId;
    payload.client_secret = clientSecret;
  }
  let bodyText: string;
  if (oauth.tokenFormat === "json") {
    headers.set("content-type", "application/json; charset=utf-8");
    bodyText = JSON.stringify(payload);
  } else {
    headers.set("content-type", "application/x-www-form-urlencoded");
    bodyText = new URLSearchParams(payload).toString();
  }
  const at = transport.now();
  const answer = await jsonAnswer(
    transport,
    new Request(endpoint, {
      method: "POST",
      headers,
      body: bodyText,
      redirect: "manual",
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    }),
  );
  if (answer === undefined) return { kind: "unavailable" };
  const { status, body } = answer;
  if (oauth.extractTokens !== undefined) {
    let extracted: ReturnType<NonNullable<OAuthSettings["extractTokens"]>>;
    try {
      extracted = oauth.extractTokens(body, status);
    } catch {
      return { kind: "unavailable" };
    }
    if (extracted.kind === "unavailable") return { kind: "unavailable" };
    if (extracted.kind === "refused")
      return { kind: "refused", error: extracted.error };
    if (
      typeof extracted.accessToken !== "string" ||
      extracted.accessToken === ""
    )
      return { kind: "unavailable" };
    const toExpiry = (seconds: number | undefined) =>
      typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0
        ? at + Math.floor(seconds * 1000)
        : undefined;
    const accessExpiresAt = toExpiry(extracted.expiresIn);
    const refreshExpiresAt = toExpiry(extracted.refreshExpiresIn);
    return {
      kind: "tokens",
      tokens: {
        access: extracted.accessToken,
        ...(extracted.refreshToken === undefined ||
        extracted.refreshToken === ""
          ? {}
          : { refresh: extracted.refreshToken }),
        ...(accessExpiresAt === undefined ? {} : { accessExpiresAt }),
        ...(refreshExpiresAt === undefined ? {} : { refreshExpiresAt }),
        ...(extracted.scopes === undefined ? {} : { scopes: extracted.scopes }),
        ...(extracted.idToken === undefined
          ? {}
          : { idToken: extracted.idToken }),
      },
    };
  }
  if (status === 200) {
    const tokens = tokensOf(body, at);
    return tokens === undefined
      ? { kind: "unavailable" }
      : { kind: "tokens", tokens };
  }
  // RFC 6749 5.2: a refusal is a 400 (or a 401 for the client) with an error code.
  if ((status === 400 || status === 401) && typeof body.error === "string")
    return { kind: "refused", error: body.error };
  return { kind: "unavailable" };
}

/** Whose account the tokens are for, as the definition says to read it; undefined when it cannot be told. */
export async function readAccount(
  oauth: OAuthSettings,
  tokens: Tokens,
  transport: OAuthTransport,
): Promise<
  | {
      readonly subject: string;
      readonly label: string;
      readonly avatar?: string;
    }
  | undefined
> {
  let account: Json | undefined;
  const { url, method, params, headers: accountHeaders, body } = oauth.account;
  if (url === undefined) {
    // The id_token came from the token URL itself, over TLS, so it is taken as the server's word
    // without checking its signature (OpenID Connect Core 3.1.3.7).
    account =
      tokens.idToken === undefined ? undefined : claimsOf(tokens.idToken);
  } else {
    if (checkDestination(url, transport.destinations).kind === "refused")
      return undefined;
    const requestUrl = new URL(url);
    if (params !== undefined) {
      for (const [key, value] of Object.entries(params)) {
        requestUrl.searchParams.set(key, value);
      }
    }
    const headers = new Headers({
      accept: "application/json",
      ...accountHeaders,
    });
    // Authorization is always set last so static headers cannot override it.
    headers.set("authorization", `Bearer ${tokens.access}`);
    const requestMethod = method ?? "GET";
    let requestBody: string | undefined;
    if (requestMethod === "POST" && body !== undefined) {
      headers.set("content-type", "application/json; charset=utf-8");
      requestBody = JSON.stringify(body);
    }
    const answer = await jsonAnswer(
      transport,
      new Request(requestUrl.toString(), {
        method: requestMethod,
        headers,
        ...(requestBody === undefined ? {} : { body: requestBody }),
        redirect: "manual",
        signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
      }),
    );
    account = answer?.status === 200 ? answer.body : undefined;
  }
  if (account === undefined) return undefined;
  const claims = account;
  // A definition reads what it expects, and an account that is not that tells no one.
  const read = (part: "subject" | "label"): Json | undefined => {
    try {
      return oauth.account[part](claims);
    } catch {
      return undefined;
    }
  };
  const subject = read("subject");
  const label = read("label");
  const said = (value: Json | undefined): string | undefined => {
    const text =
      typeof value === "string"
        ? value
        : typeof value === "number" && Number.isSafeInteger(value)
          ? String(value)
          : undefined;
    return text !== undefined &&
      text.trim() !== "" &&
      text.length <= ACCOUNT_PART_LIMIT &&
      // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is refused
      !/[\u0000-\u001f\u007f]/.test(text)
      ? text
      : undefined;
  };
  const safeAvatar = (): string | undefined => {
    if (oauth.account.avatar === undefined) return undefined;
    let raw: Json | undefined;
    try {
      raw = oauth.account.avatar(claims);
    } catch {
      return undefined;
    }
    if (
      typeof raw !== "string" ||
      raw.trim() === "" ||
      raw.length > 1024 ||
      // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is refused
      /[\u0000-\u001f\u007f]/.test(raw)
    ) {
      return undefined;
    }
    try {
      const parsed = new URL(raw);
      return parsed.protocol === "https:" ? parsed.toString() : undefined;
    } catch {
      return undefined;
    }
  };
  const told = { subject: said(subject), label: said(label) };
  if (told.subject === undefined || told.label === undefined) return undefined;
  const avatar = safeAvatar();
  return {
    subject: told.subject,
    label: told.label,
    ...(avatar === undefined ? {} : { avatar }),
  };
}

// What the server answered, as a JSON object, or undefined when it did not answer with one.
async function jsonAnswer(
  transport: OAuthTransport,
  request: Request,
): Promise<
  { readonly status: number; readonly body: Record<string, Json> } | undefined
> {
  let response: Response;
  try {
    response = await transport.fetch(request);
  } catch {
    return undefined;
  }
  const text = await limitedText(response);
  if (text === undefined) return undefined;
  try {
    const body = JSON.parse(text) as Json;
    return body !== null && typeof body === "object" && !Array.isArray(body)
      ? { status: response.status, body: body as Record<string, Json> }
      : undefined;
  } catch {
    return undefined;
  }
}

async function limitedText(response: Response): Promise<string | undefined> {
  const reader = response.body?.getReader();
  if (reader === undefined) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > ANSWER_LIMIT) {
        await reader.cancel();
        return undefined;
      }
      chunks.push(value);
    }
  } catch {
    return undefined;
  }
  const whole = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    whole.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(whole);
  } catch {
    return undefined;
  }
}

function tokensOf(body: Record<string, Json>, at: number): Tokens | undefined {
  const access = body.access_token;
  if (typeof access !== "string" || access === "") return undefined;
  const refresh =
    typeof body.refresh_token === "string" && body.refresh_token !== ""
      ? body.refresh_token
      : undefined;
  const expiry = (value: Json | undefined) => {
    // Some servers send the number as a string.
    const seconds = typeof value === "string" ? Number(value) : value;
    return typeof seconds === "number" &&
      Number.isFinite(seconds) &&
      seconds > 0
      ? at + Math.floor(seconds * 1000)
      : undefined;
  };
  const accessExpiresAt = expiry(body.expires_in);
  const refreshExpiresAt = expiry(body.refresh_token_expires_in);
  const scopes =
    typeof body.scope === "string"
      ? body.scope.split(/\s+/).filter((scope) => scope !== "")
      : undefined;
  const idToken =
    typeof body.id_token === "string" && body.id_token !== ""
      ? body.id_token
      : undefined;
  return {
    access,
    ...(refresh === undefined ? {} : { refresh }),
    ...(accessExpiresAt === undefined ? {} : { accessExpiresAt }),
    ...(refreshExpiresAt === undefined ? {} : { refreshExpiresAt }),
    ...(scopes === undefined ? {} : { scopes }),
    ...(idToken === undefined ? {} : { idToken }),
  };
}

function claimsOf(idToken: string): Json | undefined {
  const payload = idToken.split(".")[1];
  if (payload === undefined) return undefined;
  try {
    const padded = payload.replaceAll("-", "+").replaceAll("_", "/");
    const bytes = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
    const claims = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    ) as Json;
    return claims !== null && typeof claims === "object" ? claims : undefined;
  } catch {
    return undefined;
  }
}

function formEncode(value: string): string {
  return new URLSearchParams({ v: value }).toString().slice(2);
}
