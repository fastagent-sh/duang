import {
  type CLOCK_PLACEHOLDERS,
  type HmacSignature,
  type Injection,
  isHeaderName,
  isHeaderValue,
  type Json,
} from "@duang-ai/engine/definition";
import { isSafePath } from "@duang-ai/engine/match";
import type { PreparedBody, PreparedRequest } from "@duang-ai/engine/request";
import { Redacted } from "effect";
import { serialized } from "./outbound";

/** The plaintext key-value fields of one secret. Wrapped immediately in `Redacted` (`Secret`). */
export type PlaintextSecret = Readonly<Record<string, string>>;

/** The parts of one secret, by the field names the provider declares. Wrapped in `Redacted` so logs, errors, and `JSON.stringify` render `<redacted>`. */
export type Secret = Redacted.Redacted<PlaintextSecret>;

export const redactSecret = (fields: PlaintextSecret): Secret =>
  Redacted.make(fields);

/**
 * Puts a secret into a request. The result replaces what the caller put in the same place, so a
 * caller cannot choose the credential. Nothing here puts a secret value into an error.
 *
 * `now` is the moment the request is sent, in milliseconds: a timestamp in the request and the
 * time a signature is made at are the same one reading, and each attempt reads its own. A
 * signature is made over the request as every other injection leaves it, which a definition
 * ensures by putting it last.
 */
export async function inject(
  request: PreparedRequest,
  injections: readonly Injection[],
  secret: Secret,
  now: number,
  allowedHosts?: readonly string[],
): Promise<PreparedRequest> {
  const fields = Redacted.value(secret);
  let headers: Record<string, string> = { ...request.headers };
  let url = request.url;
  let body = request.body;
  const clock = clockOf(now);
  for (const injection of injections) {
    if (injection.in === "basic") {
      const username = fill(injection.username, fields, clock);
      // RFC 7617: the user id cannot contain a colon, or the pair could not be split again.
      if (username.includes(":"))
        throw new Error("A basic username cannot contain a colon");
      const pair = `${username}:${fill(injection.password, fields, clock)}`;
      headers = withHeader(headers, "authorization", `Basic ${base64(pair)}`);
      continue;
    }
    if (injection.in === "path") {
      url = withPathPrefix(
        url,
        fill(injection.value, fields, clock, encodeURIComponent),
      );
      continue;
    }
    if (injection.in === "host") {
      url =
        injection.mode === "replace"
          ? withReplacedHost(
              url,
              fill(injection.value, fields, clock),
              allowedHosts,
            )
          : withHostPrefix(
              url,
              fill(injection.value, fields, clock, encodeHostLabel),
            );
      continue;
    }
    const value =
      "sign" in injection
        ? await sign(
            injection.sign,
            { method: request.method, url, body },
            fields,
            clock,
          )
        : fill(injection.value, fields, clock);
    switch (injection.in) {
      case "header":
        headers = withHeader(headers, injection.name, value);
        break;
      case "query":
        url = withQuery(url, injection.name, value);
        break;
      case "body":
        body = withBodyField(body, injection.name, value);
        break;
    }
  }
  return { ...request, url, headers, ...(body === undefined ? {} : { body }) };
}

/** What the clock says in a template, for the moment a request is sent. */
type Clock = Readonly<Record<(typeof CLOCK_PLACEHOLDERS)[number], string>>;

function clockOf(now: number): Clock {
  return {
    now_ms: String(Math.trunc(now)),
    now_s: String(Math.floor(now / 1000)),
    now_iso: new Date(now).toISOString(),
  };
}

function fill(
  template: string,
  secret: PlaintextSecret,
  clock: Clock,
  encode: (text: string) => string = (text) => text,
): string {
  return template.replace(/\{([^{}]*)\}/g, (_, name: string) => {
    if (Object.hasOwn(clock, name)) return clock[name as keyof Clock];
    if (!Object.hasOwn(secret, name))
      throw new Error(`The credential has no field ${name}`);
    return encode(secret[name] as string);
  });
}

/** The request as it is about to be sent, which is what a signature is made over. */
interface Signed {
  readonly method: string;
  readonly url: string;
  readonly body: PreparedBody | undefined;
}

async function sign(
  signature: HmacSignature,
  request: Signed,
  secret: PlaintextSecret,
  clock: Clock,
): Promise<string> {
  const parsed = new URL(request.url);
  const query = parsed.search.slice(1);
  const sent = serialized(request.body);
  if (sent !== undefined && typeof sent.payload !== "string")
    throw new Error("A request with a binary body is not signed");
  const parts: Record<string, string> = {
    method: request.method,
    path: parsed.pathname,
    query,
    path_query: parsed.pathname + (query === "" ? "" : `?${query}`),
    body: sent === undefined ? "" : (sent.payload as string),
  };
  const message = signature.over.replace(/\{([^{}]*)\}/g, (_, name: string) => {
    if (Object.hasOwn(parts, name)) return parts[name] as string;
    if (Object.hasOwn(clock, name)) return clock[name as keyof Clock];
    if (!Object.hasOwn(secret, name))
      throw new Error(`The credential has no field ${name}`);
    return secret[name] as string;
  });
  const material = secret[signature.secret];
  if (material === undefined)
    throw new Error(`The credential has no field ${signature.secret}`);
  const key = await crypto.subtle.importKey(
    "raw",
    decode(material, signature.secretEncoding ?? "utf8"),
    { name: "HMAC", hash: `SHA-${signature.hmac.slice(3)}` },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message),
  );
  return encode(new Uint8Array(mac), signature.encoding);
}

function decode(
  text: string,
  encoding: "utf8" | "base64" | "base64url",
): Uint8Array<ArrayBuffer> {
  if (encoding === "utf8") return new TextEncoder().encode(text);
  const plain = text.replaceAll("-", "+").replaceAll("_", "/");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(plain) || plain.length % 4 === 1)
    throw new Error("The secret is not the encoding it is said to be");
  const binary = atob(plain.padEnd(Math.ceil(plain.length / 4) * 4, "="));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function encode(
  bytes: Uint8Array,
  encoding: "hex" | "base64" | "base64url" | "base64url-padded",
): string {
  if (encoding === "hex")
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
      "",
    );
  const text = btoa(String.fromCharCode(...bytes));
  if (encoding === "base64") return text;
  const url = text.replaceAll("+", "-").replaceAll("/", "_");
  return encoding === "base64url-padded" ? url : url.replaceAll("=", "");
}

function withPathPrefix(url: string, prefix: string): string {
  const parsed = new URL(url);
  // A secret is one segment of the path: whatever it holds, it cannot reach another one.
  if (!isSafePath(prefix))
    throw new Error("The credential cannot go in the path");
  parsed.pathname = prefix + parsed.pathname;
  return parsed.toString();
}

// Single RFC 1123 DNS label: prevents dot/slash/userinfo/port injection into the target URL.
const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function encodeHostLabel(value: string): string {
  if (!DNS_LABEL.test(value))
    throw new Error("The credential cannot go in the host");
  return value.toLowerCase();
}

function withReplacedHost(
  url: string,
  target: string,
  allowedHosts: readonly string[] | undefined,
): string {
  const parsed = new URL(url);
  if (
    parsed.protocol !== "https:" ||
    parsed.username !== "" ||
    parsed.password !== ""
  )
    throw new Error("The credential cannot go in the host");
  const nextHost = target.toLowerCase();
  if (
    nextHost === "" ||
    nextHost.length > 253 ||
    !nextHost.split(".").every((label) => DNS_LABEL.test(label))
  )
    throw new Error("The credential cannot go in the host");
  const allowed = new Set<string>();
  for (const host of allowedHosts ?? []) {
    const candidate = new URL(host);
    if (
      candidate.protocol === "https:" &&
      candidate.port === "" &&
      candidate.pathname === "/"
    )
      allowed.add(candidate.hostname.toLowerCase());
  }
  if (!allowed.has(nextHost))
    throw new Error("The replacement host is not registered for this provider");
  const expected = {
    protocol: parsed.protocol,
    port: parsed.port,
    pathname: parsed.pathname,
    search: parsed.search,
  };
  parsed.hostname = nextHost;
  const result = parsed.toString();
  const verified = new URL(result);
  if (
    verified.hostname !== nextHost ||
    verified.protocol !== expected.protocol ||
    verified.port !== expected.port ||
    verified.pathname !== expected.pathname ||
    verified.search !== expected.search ||
    verified.username !== "" ||
    verified.password !== ""
  )
    throw new Error("The credential cannot go in the host");
  return result;
}

export function withHostPrefix(url: string, prefix: string): string {
  const parsed = new URL(url);
  if (
    parsed.protocol !== "https:" ||
    parsed.username !== "" ||
    parsed.password !== ""
  )
    throw new Error("The credential cannot go in the host");
  const nextHost = `${prefix}.${parsed.hostname}`;
  if (nextHost.length > 253)
    throw new Error("The credential cannot go in the host");
  const expected = {
    protocol: parsed.protocol,
    port: parsed.port,
    pathname: parsed.pathname,
    search: parsed.search,
  };
  parsed.hostname = nextHost;
  const result = parsed.toString();
  const verified = new URL(result);
  if (
    verified.hostname !== nextHost ||
    verified.protocol !== expected.protocol ||
    verified.port !== expected.port ||
    verified.pathname !== expected.pathname ||
    verified.search !== expected.search ||
    verified.username !== "" ||
    verified.password !== ""
  )
    throw new Error("The credential cannot go in the host");
  return result;
}

function withHeader(
  headers: Record<string, string>,
  name: string,
  value: string,
): Record<string, string> {
  if (!isHeaderName(name)) throw new Error("Invalid header name");
  if (!isHeaderValue(value))
    throw new Error("The credential is not a valid header value");
  const lower = name.toLowerCase();
  const kept = Object.entries(headers).filter(
    ([existing]) => existing.toLowerCase() !== lower,
  );
  return { ...Object.fromEntries(kept), [lower]: value };
}

function withQuery(url: string, name: string, value: string): string {
  const parsed = new URL(url);
  // Other parameters keep their exact bytes; only the ones this one replaces are dropped.
  const kept = parsed.search
    .slice(1)
    .split("&")
    .filter(
      (pair) => pair !== "" && decoded(pair.split("=")[0] ?? "") !== name,
    );
  kept.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
  parsed.search = kept.join("&");
  return parsed.toString();
}

function decoded(text: string): string | undefined {
  try {
    return decodeURIComponent(text.replaceAll("+", " "));
  } catch {
    return undefined;
  }
}

function withBodyField(
  body: PreparedBody | undefined,
  name: string,
  value: string,
): PreparedBody {
  if (body === undefined) return { kind: "json", value: { [name]: value } };
  if (body.kind === "form")
    return { kind: "form", fields: { ...body.fields, [name]: value } };
  if (body.kind !== "json")
    throw new Error("A body credential requires a JSON object or form");
  const given: Json = body.value;
  if (given === null || typeof given !== "object" || Array.isArray(given))
    throw new Error("A credential goes only into a JSON object body");
  return { kind: "json", value: { ...given, [name]: value } };
}

function base64(text: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}
