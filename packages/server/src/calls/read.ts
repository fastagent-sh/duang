import type { CallId } from "@duang-ai/engine/ids";
import { Clock, Effect } from "effect";
import type { Call } from "./call";
import { CallConflict, type CallStore } from "./call-store";
import { CallStoreService, ResultStoreService } from "./ports";
import type { CallResult } from "./result";
import type { ResultStore } from "./result-store";

export interface ReadServices {
  readonly calls: CallStore;
  readonly results: ResultStore;
}

/** A call as its team's caller sees it, with what the provider returned while that is kept. */
export async function resultOf(
  results: ResultStore,
  call: Call,
  at: number,
): Promise<CallResult> {
  const readable =
    call.status.kind === "succeeded" && at < (call.resultUntil ?? 0);
  const content = readable
    ? await results.get(call.teamId, call.id)
    : undefined;
  return call.result(at, content === undefined ? {} : { content });
}

/** Effectful `resultOf` reading `ResultStoreService` and `Clock` for deterministic retention tests. */
export function resultOfEffect(
  call: Call,
): Effect.Effect<CallResult, unknown, ResultStoreService> {
  return Effect.gen(function* () {
    const results = yield* ResultStoreService;
    const at = yield* Clock.currentTimeMillis;
    return yield* Effect.tryPromise(() => resultOf(results, call, at));
  });
}

/**
 * A call that is still being carried out long after it could be is ended here, as one whose
 * outcome is not known: nothing else would, and it would otherwise stay pending for good, and
 * hold its idempotency key against every retry. Any other call is given as it is, and a call that
 * is no longer there is not given.
 */
export async function endedIfOverdue(
  calls: CallStore,
  call: Call,
  at: number,
): Promise<Call | undefined> {
  if (!call.overdue(at)) return call;
  // Read-path sweeper has no billing transaction; leave the hold marked `unresolved` until
  // `settleOrphanedCalls` settles it atomically in `ops reconcile`.
  const abandoned = call.abandon(at, { unsettled: true });
  try {
    await calls.save(abandoned, call);
    return abandoned;
  } catch (error) {
    // The process was not gone after all, and has changed the call since it was read.
    if (!(error instanceof CallConflict)) throw error;
    return calls.load(call.teamId, call.id);
  }
}

/** Effectful `endedIfOverdue` reading `CallStoreService` and `Clock` for deterministic overdue tests. */
export function endedIfOverdueEffect(
  call: Call,
): Effect.Effect<Call | undefined, unknown, CallStoreService> {
  return Effect.gen(function* () {
    const calls = yield* CallStoreService;
    const at = yield* Clock.currentTimeMillis;
    return yield* Effect.tryPromise(() => endedIfOverdue(calls, call, at));
  });
}

/** One of the team's calls, ended first if it is overdue. */
export async function loadCall(
  services: ReadServices,
  teamId: string,
  id: CallId,
  at: number,
): Promise<Call | undefined> {
  const call = await services.calls.load(teamId, id);
  return call === undefined
    ? undefined
    : endedIfOverdue(services.calls, call, at);
}

/** Reads one of the team's calls, with what the provider returned while that is kept. */
export async function readCall(
  services: ReadServices,
  teamId: string,
  id: CallId,
  at: number,
): Promise<CallResult | undefined> {
  const call = await loadCall(services, teamId, id, at);
  return call === undefined ? undefined : resultOf(services.results, call, at);
}
