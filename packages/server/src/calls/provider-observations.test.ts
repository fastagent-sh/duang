import { expect, test } from "vitest";
import type { AttemptOutcome } from "./attempt";
import { callError } from "./error";
import { type EndedAttempt, observedOf } from "./provider-observations";
import type { Credential } from "./target";

const attempt = (
  outcome: AttemptOutcome,
  given: { operation?: string | null; credential?: Credential } = {},
): EndedAttempt => ({
  operation: given.operation === undefined ? "search" : given.operation,
  credential: given.credential ?? { kind: "duang" },
  end: { at: 0, outcome },
});

// As the calls end them: a provider's errors are retried or sent elsewhere, a refusal is the input's.
const failed = (
  code: "provider_unavailable" | "rate_limited" | "provider_rejected",
): AttemptOutcome => ({
  kind: "failed",
  cause: "provider",
  disclosed: false,
  error: callError(
    code,
    code === "provider_rejected"
      ? {}
      : { recovery: "retry", scope: "provider" },
  ),
});

// A provider's health is read from every team's calls and shown to every team: what one team asks,
// or its own account's limits, must not make a provider look down to the others.
test("only the provider's own failures count against it", () => {
  expect(observedOf(attempt({ kind: "unknown" }))?.observed).toBe("failed");
  expect(observedOf(attempt(failed("provider_unavailable")))?.observed).toBe(
    "failed",
  );
  expect(observedOf(attempt(failed("rate_limited")))?.observed).toBe("failed");

  const notTheProvidersFailure = [
    // A team's own account is limited by its own plan.
    attempt(failed("rate_limited"), {
      credential: { kind: "connection", connectionId: "conn_1" },
    }),
    // What a request that matches no operation asks is the caller's.
    attempt(
      {
        kind: "received",
        status: 500,
        billing: { kind: "failed", cause: "provider", disclosed: false },
      },
      { operation: null },
    ),
    // The provider refused the input it was given.
    attempt(failed("provider_rejected")),
    // duang's own failure.
    attempt({
      kind: "failed",
      cause: "duang",
      disclosed: false,
      error: callError("internal_error"),
    }),
  ];
  for (const one of notTheProvidersFailure)
    expect(observedOf(one)?.observed).not.toBe("failed");
});
