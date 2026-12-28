import { jsonProblem } from "@duang-ai/engine/input";
import type { Call } from "./call";

/** How long a repeat of an idempotency key is recognized, counted from the first call. */
export const IDEMPOTENCY_MS = 24 * 60 * 60 * 1000;

/**
 * A hash of everything the caller sent except the key itself. Object keys are sorted first, so two
 * requests that differ only in key order are the same request.
 */
export async function fingerprintOf(request: unknown): Promise<string> {
  const problem = jsonProblem(request);
  if (problem !== undefined)
    throw new Error(`A request is JSON data: ${problem.at} ${problem.problem}`);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical(request)),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = value as Readonly<Record<string, unknown>>;
    return `{${Object.keys(entries)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(entries[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export type Replay =
  | { readonly kind: "new" }
  /** Return this call's result again; nothing is sent or charged. */
  | { readonly kind: "replay"; readonly call: Call }
  /** The first call is still running: `idempotency_conflict`. */
  | { readonly kind: "in_progress" }
  /** The key was used for a different request: `invalid_input`. */
  | { readonly kind: "mismatch" };

/**
 * What to do with a request that carries an idempotency key. `existing` is the team's call that
 * bound this key, if there is one.
 */
export function replayOf(
  existing: Call | undefined,
  given: { readonly key: string; readonly fingerprint: string },
  at: number,
): Replay {
  if (existing === undefined || at >= existing.receivedAt + IDEMPOTENCY_MS)
    return { kind: "new" };
  if (existing.idempotency?.key !== given.key)
    throw new Error("The call does not carry this idempotency key");
  if (existing.idempotency.fingerprint !== given.fingerprint)
    return { kind: "mismatch" };
  return existing.running
    ? { kind: "in_progress" }
    : { kind: "replay", call: existing };
}
