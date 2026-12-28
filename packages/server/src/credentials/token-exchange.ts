import type { Json, ProviderTokenExchange } from "@duang-ai/engine/definition";
import { Redacted } from "effect";
import { checkDestination } from "../providers/destination";
import { encodeHostLabel, type Secret, withHostPrefix } from "./inject";
import type { OAuthTransport } from "./oauth";

const EXCHANGE_TIMEOUT_MS = 10_000;
const ANSWER_LIMIT = 64 * 1024;
const PLACEHOLDER = /\{([^{}]*)\}/g;

export type ExchangeResult =
  | {
      readonly kind: "token";
      readonly token: string;
      readonly expiresAt?: number;
    }
  | { readonly kind: "refused" }
  | { readonly kind: "unavailable" };

/**
 * Exchanges long-lived connection fields (such as `appId` + `appSecret` or OAuth2
 * `client_credentials`) at the provider's token endpoint for a short-lived access token.
 */
export async function exchangeToken(
  exchange: ProviderTokenExchange,
  secret: Secret,
  transport: OAuthTransport,
): Promise<ExchangeResult> {
  const plaintext = Redacted.value(secret);
  let exchangeUrl = exchange.url;
  if (exchange.urlBy !== undefined) {
    // A value without an endpoint is refused: another data center's endpoint would be handed the
    // connection's client secret and refresh token.
    const chosen = plaintext[exchange.urlBy.field];
    if (
      typeof chosen !== "string" ||
      !Object.hasOwn(exchange.urlBy.urls, chosen)
    )
      return { kind: "refused" };
    exchangeUrl = exchange.urlBy.urls[chosen] as string;
  }
  if (exchange.hostPrefix !== undefined) {
    try {
      const prefix = interpolate(
        exchange.hostPrefix,
        plaintext,
        encodeHostLabel,
      );
      if (prefix === undefined) return { kind: "refused" };
      exchangeUrl = withHostPrefix(exchange.url, prefix);
    } catch {
      return { kind: "refused" };
    }
  }
  if (checkDestination(exchangeUrl, transport.destinations).kind === "refused")
    return { kind: "unavailable" };

  const targetUrl = new URL(exchangeUrl);
  for (const [name, template] of Object.entries(exchange.query)) {
    const value = interpolate(template, plaintext);
    if (value === undefined) return { kind: "refused" };
    targetUrl.searchParams.set(name, value);
  }

  const headers = new Headers({ accept: "application/json" });
  if (exchange.basicAuth !== undefined) {
    const username = interpolate(exchange.basicAuth.username, plaintext);
    const password = interpolate(exchange.basicAuth.password, plaintext);
    if (username === undefined || password === undefined)
      return { kind: "refused" };
    let encoded: string;
    try {
      encoded = btoa(`${username}:${password}`);
    } catch {
      return { kind: "refused" };
    }
    headers.set("authorization", `Basic ${encoded}`);
  }
  for (const [name, template] of Object.entries(exchange.headers)) {
    const value = interpolate(template, plaintext);
    if (value === undefined) return { kind: "refused" };
    headers.set(name, value);
  }

  let body: string | undefined;
  if (exchange.method === "POST") {
    const renderedBody: Record<string, string> = {};
    for (const [name, template] of Object.entries(exchange.body)) {
      const value = interpolate(template, plaintext);
      if (value === undefined) return { kind: "refused" };
      renderedBody[name] = value;
    }
    if (exchange.format === "json") {
      headers.set("content-type", "application/json; charset=utf-8");
      body = JSON.stringify(renderedBody);
    } else {
      headers.set("content-type", "application/x-www-form-urlencoded");
      body = new URLSearchParams(renderedBody).toString();
    }
  }

  const at = transport.now();
  let response: Response;
  try {
    response = await transport.fetch(
      new Request(targetUrl.toString(), {
        method: exchange.method,
        headers,
        ...(body === undefined ? {} : { body }),
        redirect: "manual",
        signal: AbortSignal.timeout(EXCHANGE_TIMEOUT_MS),
      }),
    );
  } catch {
    return { kind: "unavailable" };
  }

  const parsed = await readJson(response);
  if (parsed === undefined) return { kind: "unavailable" };

  let extracted: ReturnType<ProviderTokenExchange["extract"]>;
  try {
    extracted = exchange.extract(parsed, response.status);
  } catch {
    return { kind: "unavailable" };
  }

  if (extracted.kind !== "token") return extracted;
  if (typeof extracted.token !== "string" || extracted.token === "")
    return { kind: "unavailable" };

  const expiresAt =
    typeof extracted.expiresIn === "number" &&
    Number.isFinite(extracted.expiresIn) &&
    extracted.expiresIn > 0
      ? at + Math.floor(extracted.expiresIn * 1000)
      : undefined;

  return {
    kind: "token",
    token: extracted.token,
    ...(expiresAt === undefined ? {} : { expiresAt }),
  };
}

function interpolate(
  template: string,
  fields: Readonly<Record<string, string>>,
  transform: (value: string) => string = (value) => value,
): string | undefined {
  let missing = false;
  const rendered = template.replace(PLACEHOLDER, (_, name: string) => {
    const value = Object.hasOwn(fields, name) ? fields[name] : undefined;
    if (typeof value !== "string" || value === "") {
      missing = true;
      return "";
    }
    return transform(value);
  });
  return missing ? undefined : rendered;
}

async function readJson(response: Response): Promise<Json | undefined> {
  const reader = response.body?.getReader();
  if (reader === undefined) return undefined;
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
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(whole));
  } catch {
    return undefined;
  }
}
