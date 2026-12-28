import type { AttemptEnd } from "./attempt";
import type { Credential } from "./target";

/** One attempt that has ended, as it is stored. */
export interface EndedAttempt {
  /** The operation's key; `null` for a request that matched no operation. */
  readonly operation: string | null;
  readonly credential: Credential;
  readonly end: AttemptEnd;
}

/**
 * What one attempt says of its provider: it answered, it failed, or nothing. What it says is told
 * to every team (as the provider's health in discovery), so only a failure that is the provider's
 * own is one: no team, by what it asks or by its own account, can make a provider look down to
 * the others.
 */
export function observedOf(
  attempt: EndedAttempt,
): { operation: string; observed: "answered" | "failed" } | undefined {
  // What a request that matches no operation asks is the caller's to say, so whatever the provider
  // answers to it, even an error of its own, may be the request's doing.
  const { operation } = attempt;
  if (operation === null) return undefined;
  const observed = observation(attempt);
  return observed === undefined ? undefined : { operation, observed };
}

function observation(attempt: EndedAttempt): "answered" | "failed" | undefined {
  const { outcome } = attempt.end;
  switch (outcome.kind) {
    case "succeeded":
    case "no_result":
      return "answered";
    case "received":
      return outcome.billing.kind === "failed" &&
        outcome.billing.cause === "provider"
        ? "failed"
        : "answered";
    case "unknown":
    case "expired":
      return "failed";
    case "accepted":
      return undefined;
    case "failed":
      // duang's own failure, or the caller's, is not the provider's.
      if (outcome.cause !== "provider") return undefined;
      switch (outcome.error.code) {
        case "provider_unavailable":
          return "failed";
        // A team's own account is limited by its own plan; the deployment's, and a route that
        // takes no account, by what the provider allows everyone.
        case "rate_limited":
          return attempt.credential.kind === "connection"
            ? undefined
            : "failed";
        default:
          // The provider answered, refusing what it was asked or the account it was asked with.
          return "answered";
      }
  }
}
