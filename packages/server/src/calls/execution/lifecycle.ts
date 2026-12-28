import { Effect, Exit } from "effect";
import type { Call } from "../call";
import { InFlightAttempt } from "./attempt";
import type { ExecutionServices } from "./contract";
import type { Sending } from "./sending";

/**
 * Runs one attempt inside `Effect.acquireUseRelease` so an unexpected failure or fiber
 * interruption between `InFlightAttempt.begin` and persisting the attempt's end always abandons
 * the call as `outcome_unknown` (preserving any reserved hold for reconciliation) without ever
 * overwriting an attempt whose end was already persisted.
 */
export function runAttemptEffect<A, Tx>(
  services: ExecutionServices<Tx>,
  started: Call,
  given: {
    readonly teamId: string;
    readonly provider: string;
    readonly operation?: string;
    readonly sending: Sending;
  },
  use: (attempt: InFlightAttempt<Tx>) => Effect.Effect<A, unknown>,
): Effect.Effect<A, unknown> {
  return Effect.acquireUseRelease(
    Effect.tryPromise(() => InFlightAttempt.begin(services, started, given)),
    use,
    (attempt, exit) =>
      Effect.gen(function* () {
        if (Exit.isSuccess(exit) || attempt.concluded) return;
        // Keep the original failure/interruption visible; a lost persist is swept by overdue detection.
        yield* Effect.tryPromise(() => attempt.abandon()).pipe(Effect.ignore);
      }),
  );
}

/** Promise boundary helper for running a scoped attempt from async execution entrypoints. */
export function runAttemptScoped<A, Tx>(
  services: ExecutionServices<Tx>,
  started: Call,
  given: {
    readonly teamId: string;
    readonly provider: string;
    readonly operation?: string;
    readonly sending: Sending;
  },
  use: (attempt: InFlightAttempt<Tx>) => Promise<A>,
): Promise<A> {
  return Effect.runPromise(
    runAttemptEffect(services, started, given, (attempt) =>
      Effect.tryPromise(() => use(attempt)),
    ),
  );
}
