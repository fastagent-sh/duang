import type { Json } from "@duang-ai/engine/definition";

/**
 * What a cursor is tied to, so it works only for the query it came from: what kind of page it is
 * for, then whatever else makes that query this one. Every part must be the same to open it.
 */
export type CursorBinding = readonly string[];

export type OpenedCursor =
  | {
      readonly kind: "valid";
      /** The input fields the page replaces. */
      readonly set: Readonly<Record<string, Json>>;
    }
  | { readonly kind: "invalid" };

/** A secret of the deployment's, at least 32 bytes; cursors made with another key do not open. */
export function cursorKey(secret: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (secret.length < 32) throw new Error("A cursor key is at least 32 bytes");
  return crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

const cursorEncoder = new TextEncoder();
const cursorDecoder = new TextDecoder("utf-8", {
  fatal: true,
  ignoreBOM: false,
});

/**
 * A token the caller cannot read into or change: the binding and the page's fields are signed, so
 * nothing needs storing and a cursor cannot be used for another team, operation, provider or query.
 */
export async function sealCursor(
  key: CryptoKey,
  binding: CursorBinding,
  set: Readonly<Record<string, Json>>,
): Promise<string> {
  const payload = cursorEncoder.encode(JSON.stringify({ binding, set }));
  const mac = await crypto.subtle.sign("HMAC", key, payload);
  return `${toBase64Url(payload)}.${toBase64Url(new Uint8Array(mac))}`;
}

export async function openCursor(
  key: CryptoKey,
  token: string,
  expected: CursorBinding,
): Promise<OpenedCursor> {
  const invalid = { kind: "invalid" } as const;
  const parts = token.split(".");
  const [payloadPart, macPart] = parts;
  if (parts.length !== 2 || payloadPart === undefined || macPart === undefined)
    return invalid;
  const payload = fromBase64Url(payloadPart);
  const mac = fromBase64Url(macPart);
  if (payload === undefined || mac === undefined) return invalid;
  if (!(await crypto.subtle.verify("HMAC", key, mac, payload))) return invalid;
  const opened = parse(payload);
  if (
    opened === undefined ||
    JSON.stringify(opened.binding) !== JSON.stringify(expected)
  )
    return invalid;
  return { kind: "valid", set: opened.set };
}

function parse(
  payload: Uint8Array<ArrayBuffer>,
): { binding: unknown; set: Record<string, Json> } | undefined {
  try {
    const value: unknown = JSON.parse(cursorDecoder.decode(payload));
    if (
      value === null ||
      typeof value !== "object" ||
      !("binding" in value) ||
      !("set" in value) ||
      value.set === null ||
      typeof value.set !== "object" ||
      Array.isArray(value.set)
    )
      return undefined;
    return { binding: value.binding, set: value.set as Record<string, Json> };
  } catch {
    return undefined;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return undefined;
  try {
    const padded = text.replaceAll("-", "+").replaceAll("_", "/");
    const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return undefined;
  }
}
