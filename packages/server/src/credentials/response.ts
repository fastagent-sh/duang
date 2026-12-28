import {
  CLOCK_PLACEHOLDERS,
  type Injection,
  type Json,
} from "@duang-ai/engine/definition";
import { parseStrictJson } from "@duang-ai/engine/strict-json";
import { Redacted } from "effect";
import type { Secret } from "./inject";

export const RESPONSE_LIMIT = 8 * 1024 * 1024;
export type ResponseRefusal =
  | "too_large"
  | "unsupported_content"
  | "invalid_content"
  | "read_failed";

/** What the provider answered once secrets and unsafe headers are removed. */
export interface ProviderContent {
  readonly http: {
    readonly status: number;
    readonly headers: Readonly<Record<string, string>>;
  };
  /** Absent for an empty body. */
  readonly data?: Json;
}
export type SafeResponse =
  | { readonly kind: "response"; readonly content: ProviderContent }
  | { readonly kind: "refused"; readonly reason: ResponseRefusal };

const REMOVED_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "set-cookie",
  "set-cookie2",
  "content-length",
  "content-encoding",
  // These describe the original bytes, not the sanitized representation.
  "etag",
  "content-md5",
  "digest",
  "content-digest",
  "repr-digest",
  "content-range",
  "accept-ranges",
]);

/** Credential-service internal: only sanitized content crosses the service boundary.
 * The supplied Response must contain decoded UTF-8 bytes. Compressed and binary payloads are
 * refused until a reviewed decoder exists; this does not claim to recognize arbitrary secret encodings.
 */
export async function safeResponse(
  response: Response,
  secret: Secret,
  injections: readonly Injection[],
  providerInjections: readonly Injection[] = injections,
): Promise<SafeResponse> {
  const refuse = async (reason: ResponseRefusal): Promise<SafeResponse> => {
    try {
      await response.body?.cancel();
    } catch {
      return { kind: "refused", reason: "read_failed" };
    }
    return { kind: "refused", reason };
  };
  if (response.status < 200 || response.status > 599)
    return refuse("invalid_content");
  const encoding = response.headers.get("content-encoding");
  if (encoding && encoding.trim().toLowerCase() !== "identity")
    return refuse("unsupported_content");
  const contentType = response.headers.get("content-type") ?? "";
  const [media = "", ...parameters] = contentType.toLowerCase().split(";");
  const type = media.trim();
  // `application/dns-json` is what DNS-over-HTTPS resolvers answer in JSON with, and the only
  // type that Cloudflare's gives, whatever is asked for. `text/javascript` is what Apple's iTunes
  // Search API returns for strict JSON bodies; treating it as JSON forces `parseStrictJson`, so
  // non-JSON JavaScript payloads are still refused as `invalid_content`.
  const isJson =
    type === "application/json" ||
    type === "application/dns-json" ||
    type === "text/javascript" ||
    /^application\/[a-z0-9!#$&^_.+-]+\+json$/.test(type);
  if (response.body !== null && !isJson && type !== "text/plain")
    return refuse("unsupported_content");
  if (
    parameters.length > 1 ||
    parameters.some((p) => !/^\s*charset\s*=\s*(?:utf-8|"utf-8")\s*$/.test(p))
  )
    return refuse("unsupported_content");
  const declared = response.headers.get("content-length");
  if (
    declared !== null &&
    (!/^\d+$/.test(declared) || Number(declared) > RESPONSE_LIMIT)
  )
    return refuse("too_large");
  const chunks: Uint8Array[] = [];
  let length = 0;
  if (response.body !== null) {
    const reader = response.body.getReader();
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        length += next.value.byteLength;
        if (length > RESPONSE_LIMIT) {
          await reader.cancel();
          return { kind: "refused", reason: "too_large" };
        }
        chunks.push(next.value.slice());
      }
    } catch {
      return { kind: "refused", reason: "read_failed" };
    } finally {
      reader.releaseLock();
    }
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    return { kind: "refused", reason: "invalid_content" };
  }
  let data: Json | undefined;
  try {
    const redact = redactor(secret, injections, providerInjections);
    if (length > 0)
      data = isJson
        ? sanitizeJson(
            parseStrictJson(text, {
              // Providers serialize doubles with spellings that JS may round. The exact-decimal
              // check is for requests, not response metrics such as CTR. Redact the original
              // number too, before rounding can hide a numeric credential from sanitizeJson.
              number: (source, value) => {
                const safe = redact(source);
                if (safe !== source) return safe;
                // An integer that a double cannot hold is an identifier (a 19-digit message id)
                // whose rounded value would name another record, so it is given as its digits.
                return /^-?\d+$/.test(source) && !Number.isSafeInteger(value)
                  ? source
                  : value;
              },
            }),
            redact,
          )
        : redact(text);
    const headers: Record<string, string> = Object.create(null);
    const removed = new Set(REMOVED_HEADERS);
    for (const name of (response.headers.get("connection") ?? "").split(","))
      removed.add(name.trim().toLowerCase());
    for (const [name, value] of response.headers) {
      if (removed.has(name)) continue;
      // Dropping sensitive header names avoids renaming them into a different protocol field.
      if (redact(name) !== name) continue;
      headers[name] = redact(value);
    }
    return {
      kind: "response",
      content: {
        http: { status: response.status, headers },
        ...(data === undefined ? {} : { data }),
      },
    };
  } catch {
    // Parser and redaction failures never include supplier-controlled text or secret values.
    return { kind: "refused", reason: "invalid_content" };
  }
}

function redactor(
  secret: Secret,
  injections: readonly Injection[],
  providerInjections: readonly Injection[],
): (text: string) => string {
  const fields = Redacted.value(secret);
  // Fields used solely in a `host` injection (on the provider or operation) are public tenant/region
  // subdomain labels (e.g. a Shopify shop name or Sentry `de` region) and must not be redacted out
  // of API responses or trigger short-word collisions when an operation omits the host prefix.
  const hostOnlyFields = collectHostOnlyFields([
    ...providerInjections,
    ...injections,
  ]);
  const values = new Set(
    Object.entries(fields)
      .filter(([name, value]) => value !== "" && !hostOnlyFields.has(name))
      .map(([, value]) => value),
  );
  // A template that says when the request is sent is never the same twice, and holds no secret
  // beyond the parts of it that are already in `values`.
  const timed = (template: string) =>
    CLOCK_PLACEHOLDERS.some((name) => template.includes(`{${name}}`));
  const fill = (template: string) =>
    template.replace(/\{([^{}]*)\}/g, (_, field: string) => {
      if (!Object.hasOwn(fields, field))
        throw new Error("Missing credential field");
      return fields[field] as string;
    });
  for (const injection of injections) {
    if (injection.in === "host") continue;
    if (injection.in === "basic") {
      if (timed(injection.username) || timed(injection.password)) continue;
      const pair = `${fill(injection.username)}:${fill(injection.password)}`;
      values.add(pair);
      values.add(base64(pair));
    } else if ("sign" in injection) {
      // A signature is made of the secret, not the secret itself, and the secret is in `values`.
    } else if (!timed(injection.value)) values.add(fill(injection.value));
  }
  const forms = new Set<string>();
  for (const value of values) {
    if (value === "") continue;
    forms.add(value);
    forms.add(JSON.stringify(value).slice(1, -1));
    const escaped = encodeURIComponent(value);
    forms.add(escaped);
    forms.add(escaped.replace(/%[0-9A-F]{2}/g, (part) => part.toLowerCase()));
    forms.add(new URLSearchParams({ v: value }).toString().slice(2));
    forms.add(base64(value));
  }
  if (forms.size === 0) return (text) => text;
  const pattern = new RegExp(
    [...forms]
      .sort((a, b) => b.length - a.length)
      .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|"),
    "g",
  );
  return (text) => {
    const result = text.replace(pattern, "[redacted]");
    // Short credentials can occur inside the marker itself; fail closed rather than echo one.
    pattern.lastIndex = 0;
    if (pattern.test(result)) throw new Error("Cannot safely redact content");
    pattern.lastIndex = 0;
    return result;
  };
}

function sanitizeJson(value: Json, redact: (text: string) => string): Json {
  if (typeof value === "string") return redact(value);
  if (value === null || typeof value !== "object") {
    const original = JSON.stringify(value);
    const safe = redact(original);
    return safe === original ? value : safe;
  }
  if (Array.isArray(value))
    return value.map((item) => sanitizeJson(item, redact));
  const entries: [string, Json][] = [];
  const keys = new Set<string>();
  for (const [key, child] of Object.entries(value)) {
    const safeKey = redact(key);
    if (keys.has(safeKey))
      throw new Error("Redaction collides with another key");
    keys.add(safeKey);
    entries.push([safeKey, sanitizeJson(child, redact)]);
  }
  return Object.fromEntries(entries);
}

function collectHostOnlyFields(injections: readonly Injection[]): Set<string> {
  const hostFields = new Set<string>();
  const otherFields = new Set<string>();
  const addPlaceholders = (template: string, out: Set<string>) => {
    for (const match of template.matchAll(/\{([^{}]*)\}/g)) {
      if (match[1] !== undefined) out.add(match[1]);
    }
  };
  for (const injection of injections) {
    if (injection.in === "host") {
      addPlaceholders(injection.value, hostFields);
    } else if (injection.in === "basic") {
      addPlaceholders(injection.username, otherFields);
      addPlaceholders(injection.password, otherFields);
    } else if ("sign" in injection) {
      otherFields.add(injection.sign.secret);
      addPlaceholders(injection.sign.over, otherFields);
    } else {
      addPlaceholders(injection.value, otherFields);
    }
  }
  for (const field of otherFields) hostFields.delete(field);
  return hostFields;
}

function base64(text: string): string {
  let bytes = "";
  for (const byte of new TextEncoder().encode(text))
    bytes += String.fromCharCode(byte);
  return btoa(bytes);
}
