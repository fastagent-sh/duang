import type { InputData, Json } from "@duang-ai/engine/definition";
import { fingerprintOf } from "./idempotency";

/**
 * The cursor of a capability's next page. A page of a list is the provider's: its token means
 * something to the operation that gave it, and to no other. So the cursor names that operation and
 * carries what changes in its input for the page after, and the call that carries it is asked of
 * that operation alone, with the same question as the page it came from.
 */
const PREFIX = "dc1.";

/** The question a cursor pages: what the capability was asked, without the cursor. */
async function questionOf(
  capability: string,
  input: Readonly<Record<string, Json>>,
): Promise<string> {
  return (await fingerprintOf({ capability, input })).slice(0, 16);
}

function encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decode(packed: string): string {
  const base64 = packed.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return new TextDecoder().decode(
    Uint8Array.from(binary, (char) => char.charCodeAt(0)),
  );
}

export async function issueCursor(
  operation: string,
  set: InputData,
  asked: {
    readonly capability: string;
    readonly input: Readonly<Record<string, Json>>;
  },
): Promise<string> {
  return `${PREFIX}${encode(
    JSON.stringify({
      o: operation,
      s: set,
      q: await questionOf(asked.capability, asked.input),
    }),
  )}`;
}

export type ReadCursor =
  | {
      readonly kind: "valid";
      /** The key of the operation that gave the page. */
      readonly operation: string;
      /** The parts of its input that the next page takes in place of the first's. */
      readonly set: InputData;
    }
  | { readonly kind: "invalid"; readonly problem: string };

export async function readCursor(
  token: string,
  asked: {
    readonly capability: string;
    readonly input: Readonly<Record<string, Json>>;
  },
): Promise<ReadCursor> {
  const invalid = (problem: string): ReadCursor => ({
    kind: "invalid",
    problem,
  });
  if (!token.startsWith(PREFIX))
    return invalid(
      "is not a cursor a call gave; pass `next_cursor` exactly as it was given",
    );
  let read: { o?: unknown; s?: unknown; q?: unknown };
  try {
    read = JSON.parse(decode(token.slice(PREFIX.length)));
  } catch {
    return invalid("is damaged");
  }
  if (
    read === null ||
    typeof read !== "object" ||
    typeof read.o !== "string" ||
    read.s === null ||
    typeof read.s !== "object" ||
    Array.isArray(read.s) ||
    typeof read.q !== "string"
  )
    return invalid("is damaged");
  if (read.q !== (await questionOf(asked.capability, asked.input)))
    return invalid(
      "belongs to another question: `capability` and `input` have to be those of the call that gave it",
    );
  return { kind: "valid", operation: read.o, set: read.s as InputData };
}
