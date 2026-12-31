import {
  capabilityOutputOf,
  capabilityOutputProblems,
} from "@duang-ai/engine/capability";
import { withoutCost } from "@duang-ai/engine/cost";
import {
  type Catalog,
  DefinitionError,
  type Input,
  type Json,
  type Operation,
  type ProviderResponse,
} from "@duang-ai/engine/definition";
import { nextRequest, nextPage as pageAfter } from "@duang-ai/engine/paging";
import { type PreparedRequest, prepareRequest } from "@duang-ai/engine/request";
import { classify, outputProblems } from "@duang-ai/engine/response";
import {
  pollInputOf,
  resultInputOf,
  taskOf,
  taskStateOf,
} from "@duang-ai/engine/task";
import { Duration, Effect } from "effect";
import { DEFAULT_TIMEOUT_MS, type SendResult } from "../../credentials/service";
import type { AttemptOutcome } from "../attempt";
import type { Call } from "../call";
import type { Final } from "../call-snapshot";
import { CallConflict } from "../call-store";
import { issueCursor } from "../cursor";
import { type CallError, callError } from "../error";
import { resultOf } from "../read";
import type { CallResult, ResultContent } from "../result";
import { isBilledCredential } from "../target";
import { InFlightAttempt } from "./attempt";
import type { ExecutionServices } from "./contract";
import { chargeOf, judgeAttempt, type ServedCapability } from "./outcome";
import { type Sending, send } from "./sending";

/** Default maximum wait for a single asynchronous provider task inside a capability call. */
export const DEFAULT_ASYNC_TASK_TIMEOUT_MS = 120_000;
/** Timeout for each lightweight async status poll request. */
export const ASYNC_POLL_TIMEOUT_MS = 15_000;
/**
 * Exclusive lease held on `pollAfter` while a stateless instance polls and downloads a terminal
 * snapshot, preventing concurrent `GET /v1/calls/:callId` callers from double-downloading.
 */
export const CLAIM_LEASE_MS = ASYNC_POLL_TIMEOUT_MS + DEFAULT_TIMEOUT_MS;

export type AttemptStep =
  | { readonly kind: "done"; readonly result: CallResult }
  | { readonly kind: "next"; readonly call: Call; readonly final: Final };

export interface AsyncAttemptContext<Tx> {
  readonly services: ExecutionServices<Tx>;
  readonly providers?: Pick<Catalog, "operation" | "providers">;
  readonly teamId: string;
  readonly sending: Sending;
  readonly operation: Operation;
  readonly request: PreparedRequest;
  readonly input: Input;
  readonly served?: ServedCapability;
  readonly submitTimeoutMs: number;
  /**
   * Maximum inline wait (ms) on `POST /v1/calls` before yielding `202 pending` for stateless
   * `GET /v1/calls/:callId` polling. `0` returns immediately after submit; omitted waits up to
   * `asyncTaskTimeoutMs`.
   */
  readonly waitMs?: number;
  readonly canFallback: boolean;
  readonly syncNow: Effect.Effect<number>;
}

type PollStep =
  | AttemptStep
  | { readonly kind: "still_running"; readonly nextWaitMs: number };

type RuleResult<A> =
  | { readonly ok: true; readonly value: A }
  | { readonly ok: false };

function evalRule<A>(fn: () => A): RuleResult<A> {
  try {
    return { ok: true, value: fn() };
  } catch (error) {
    if (error instanceof DefinitionError) return { ok: false };
    throw error;
  }
}

function providerOperation(
  catalog: Pick<Catalog, "providers">,
  providerName: string,
  operationName: string,
): Operation | undefined {
  return catalog.providers
    .find((provider) => provider.name === providerName)
    ?.operations.find((operation) => operation.name === operationName);
}

function toProviderResponse(
  sent: Extract<SendResult, { kind: "response" }>,
): ProviderResponse {
  return {
    status: sent.content.http.status,
    headers: sent.content.http.headers,
    body: (sent.content.data ?? null) as Json,
  };
}

function hasPaidMeters(operation: Operation): boolean {
  return (
    operation.usage !== undefined &&
    Object.keys(operation.usage.meters).length > 0
  );
}

function sendSafe<Tx>(
  services: ExecutionServices<Tx>,
  given: {
    readonly teamId: string;
    readonly sending: Sending;
    readonly request: PreparedRequest;
    readonly timeoutMs: number;
  },
): Effect.Effect<SendResult | undefined> {
  return Effect.tryPromise(() => send(services, given)).pipe(
    Effect.orElseSucceed(() => undefined),
  );
}

function finishImmediate<Tx>(
  attempt: InFlightAttempt<Tx>,
  operation: Operation,
  sent: SendResult | undefined,
  context: AsyncAttemptContext<Tx>,
): Effect.Effect<AttemptStep, unknown> {
  const providers = context.providers ?? context.services.catalog;
  return Effect.tryPromise(async () => {
    const judged = await judgeAttempt(
      attempt,
      operation,
      sent,
      { input: context.input, providers },
      context.served,
    );
    if (judged.kind === "repair") {
      return {
        kind: "done" as const,
        result: await attempt.repair(judged.ended, judged.reason),
      };
    }
    if (judged.final.kind === "succeeded" || context.served === undefined) {
      return {
        kind: "done" as const,
        result: await attempt.settle(
          judged.ended,
          judged.final,
          judged.content,
        ),
      };
    }
    return {
      kind: "next" as const,
      call: await attempt.close(judged.ended),
      final: judged.final,
    };
  });
}

function endPendingFailure<Tx>(
  attempt: InFlightAttempt<Tx>,
  error: CallError,
  finishOnTerminal: boolean,
  cause: "duang" | "provider" = "provider",
): Effect.Effect<AttemptStep, unknown> {
  const outcome: Extract<AttemptOutcome, { kind: "failed" }> = {
    kind: "failed",
    cause,
    disclosed: false,
    error,
  };
  if (finishOnTerminal) {
    return Effect.tryPromise(async () => ({
      kind: "done" as const,
      result: await attempt.finishTask(outcome),
    }));
  }
  return Effect.tryPromise(async () => ({
    kind: "next" as const,
    call: await attempt.closeTask(outcome),
    final: { kind: "failed" as const, error },
  }));
}

function expirePending<Tx>(
  attempt: InFlightAttempt<Tx>,
  canFallback: boolean,
): Effect.Effect<AttemptStep, unknown> {
  return Effect.tryPromise(async () => {
    if (canFallback) {
      return {
        kind: "next" as const,
        call: await attempt.closeTask({ kind: "expired" }),
        final: {
          kind: "failed" as const,
          error: callError("call_expired"),
        },
      };
    }
    return {
      kind: "done" as const,
      result: await attempt.finishTask({ kind: "expired" }),
    };
  });
}

interface PollOnceContext<Tx> {
  readonly attempt: InFlightAttempt<Tx>;
  readonly services: ExecutionServices<Tx>;
  readonly providers: Pick<Catalog, "operation" | "providers">;
  readonly teamId: string;
  readonly sending: Sending;
  readonly operation: Operation;
  readonly pollOp: Operation;
  readonly resultOp: Operation | undefined;
  readonly input: Input;
  readonly taskId: string;
  readonly served: ServedCapability | undefined;
  readonly finishOnTerminal: boolean;
  /**
   * When polling inside `POST /v1/calls`'s inline wait window, keep `pollAfter` pushed past this
   * timestamp while continuing inline so concurrent `GET` calls do not race the inline loop.
   */
  readonly inlineLeaseUntil?: number;
  readonly taskDeadline: number;
  readonly intervalMs: number;
  readonly syncNow: Effect.Effect<number>;
}

/**
 * Executes one upstream status poll (and optional terminal result fetch, deferred metering,
 * classification, and settlement) for a `pending` asynchronous task. Shared by inline waiting on
 * `POST /v1/calls` and stateless Pull-Advance on `GET /v1/calls/:callId`.
 */
function pollPendingOnceEffect<Tx>(
  ctx: PollOnceContext<Tx>,
): Effect.Effect<PollStep, unknown> {
  return Effect.gen(function* () {
    const {
      attempt,
      services,
      providers,
      teamId,
      sending,
      operation,
      pollOp,
      resultOp,
      input,
      taskId,
      served,
      finishOnTerminal,
      inlineLeaseUntil,
      taskDeadline,
      intervalMs,
      syncNow,
    } = ctx;

    const fail = (error: CallError, cause: "duang" | "provider" = "provider") =>
      endPendingFailure(attempt, error, finishOnTerminal, cause);

    const scheduleNext = (polledAt: number, nextWaitMs: number) =>
      Effect.gen(function* () {
        const nextPollAt = polledAt + nextWaitMs;
        const desiredPollAfter =
          inlineLeaseUntil !== undefined && nextPollAt <= inlineLeaseUntil
            ? Math.max(nextPollAt, inlineLeaseUntil + CLAIM_LEASE_MS)
            : nextPollAt;
        yield* Effect.tryPromise(() => attempt.pollAgain(desiredPollAfter));
        return { kind: "still_running" as const, nextWaitMs };
      });

    const now = yield* syncNow;
    const pollPreparedResult = evalRule(() =>
      prepareRequest(
        providers,
        pollOp.key,
        pollInputOf(operation, input, taskId),
      ),
    );
    if (
      !pollPreparedResult.ok ||
      pollPreparedResult.value.kind !== "prepared"
    ) {
      return yield* fail(
        callError("provider_unavailable", {
          recovery: "retry",
          scope: "provider",
        }),
      );
    }
    const pollPrepared = pollPreparedResult.value;

    const pollSent = yield* sendSafe(services, {
      teamId,
      sending,
      request: pollPrepared.request,
      timeoutMs: Math.min(
        ASYNC_POLL_TIMEOUT_MS,
        Math.max(1_000, taskDeadline - now),
      ),
    });
    const polledAt = yield* syncNow;

    if (pollSent === undefined || pollSent.kind === "no_answer") {
      return yield* scheduleNext(polledAt, intervalMs);
    }

    if (pollSent.kind === "not_sent") {
      if (
        pollSent.reason === "authorization_revoked" ||
        pollSent.reason === "definition_changed"
      ) {
        const reason =
          pollSent.reason === "authorization_revoked"
            ? "authorization_revoked"
            : "credential_refused";
        const cause =
          pollSent.reason === "authorization_revoked" ? "provider" : "duang";
        const err =
          cause === "provider"
            ? callError("provider_rejected")
            : callError("internal_error");
        if (sending.kind === "connection") {
          return {
            kind: "done" as const,
            result: yield* Effect.tryPromise(() =>
              attempt.repairTask(
                { kind: "failed", cause, disclosed: false, error: err },
                reason,
              ),
            ),
          };
        }
        return yield* fail(callError("internal_error"), "duang");
      }
      if (
        pollSent.reason === "authorization_unavailable" ||
        pollSent.reason === "unreachable"
      ) {
        return yield* scheduleNext(polledAt, intervalMs);
      }
      return yield* fail(callError("internal_error"), "duang");
    }

    if (pollSent.kind === "refused") {
      return yield* fail(
        callError("provider_unavailable", {
          recovery: "switch_provider",
          scope: "provider",
        }),
      );
    }

    const pollResponse = toProviderResponse(pollSent);
    const pollClass = classify(pollOp, pollPrepared.input, pollResponse);
    attempt.observeManagedResponse(
      operation.key,
      pollResponse.status,
      pollClass.kind === "failed" ? pollClass.error : undefined,
    );
    if (pollClass.kind === "failed") {
      if (
        pollClass.error === "credential_refused" ||
        pollClass.error === "missing_scopes"
      ) {
        const authFailure = pollClass.error;
        if (sending.kind === "duang") {
          return yield* fail(callError("internal_error"), "duang");
        }
        if (sending.kind === "connection") {
          return {
            kind: "done" as const,
            result: yield* Effect.tryPromise(() =>
              attempt.repairTask(
                {
                  kind: "failed",
                  cause: "provider",
                  disclosed: false,
                  error: callError("provider_rejected"),
                },
                authFailure,
              ),
            ),
          };
        }
        return yield* fail(
          callError("provider_rejected", {
            providerStatus: pollResponse.status,
            providerResponse: withoutCost(pollOp, pollResponse.body),
          }),
        );
      }
      if (
        pollClass.error === "rate_limited" ||
        pollClass.error === "provider_unavailable"
      ) {
        const retryMs =
          pollClass.retryAfterS === undefined
            ? intervalMs
            : Math.max(intervalMs, pollClass.retryAfterS * 1000);
        return yield* scheduleNext(polledAt, retryMs);
      }
      return yield* fail(
        callError("provider_rejected", {
          providerStatus: pollResponse.status,
          providerResponse: withoutCost(pollOp, pollResponse.body),
        }),
      );
    }

    if (pollClass.kind === "no_result") {
      return yield* fail(
        callError("provider_unavailable", {
          recovery: "retry",
          scope: "provider",
          providerStatus: pollResponse.status,
        }),
      );
    }

    const stateResult = evalRule(() =>
      taskStateOf(operation, input, taskId, pollResponse),
    );
    if (!stateResult.ok) {
      return yield* fail(
        callError("provider_unavailable", {
          recovery: "retry",
          scope: "provider",
          providerStatus: pollResponse.status,
        }),
      );
    }
    const state = stateResult.value;

    if (state === "running") {
      return yield* scheduleNext(polledAt, intervalMs);
    }

    if (state === "failed" || state === "billed_failure") {
      return yield* fail(
        callError("provider_unavailable", {
          recovery: "retry",
          scope: "provider",
          providerStatus: pollResponse.status,
        }),
      );
    }

    // Task succeeded: fetch separate result if configured, otherwise read from pollResponse.
    let terminalResponse = pollResponse;
    let terminalMeterOp: Operation | undefined;
    let terminalMeterInput: Input | undefined;

    if (resultOp !== undefined) {
      const resultPreparedResult = evalRule(() => {
        const resultInput = resultInputOf(
          operation,
          input,
          taskId,
          pollResponse,
        );
        if (resultInput === undefined) return undefined;
        return prepareRequest(providers, resultOp.key, resultInput);
      });
      if (
        !resultPreparedResult.ok ||
        resultPreparedResult.value === undefined ||
        resultPreparedResult.value.kind !== "prepared"
      ) {
        return yield* fail(
          callError("provider_unavailable", {
            recovery: "retry",
            scope: "provider",
          }),
        );
      }
      const resultPrepared = resultPreparedResult.value;

      const resultNow = yield* syncNow;
      const resultSent = yield* sendSafe(services, {
        teamId,
        sending,
        request: resultPrepared.request,
        timeoutMs: Math.min(
          DEFAULT_TIMEOUT_MS,
          Math.max(1_000, taskDeadline - resultNow),
        ),
      });
      if (resultSent === undefined || resultSent.kind !== "response") {
        if (
          resultSent?.kind === "not_sent" &&
          (resultSent.reason === "authorization_revoked" ||
            resultSent.reason === "definition_changed") &&
          sending.kind === "connection"
        ) {
          const reason =
            resultSent.reason === "authorization_revoked"
              ? "authorization_revoked"
              : "credential_refused";
          const cause =
            resultSent.reason === "authorization_revoked"
              ? "provider"
              : "duang";
          const err =
            cause === "provider"
              ? callError("provider_rejected")
              : callError("internal_error");
          return {
            kind: "done" as const,
            result: yield* Effect.tryPromise(() =>
              attempt.repairTask(
                { kind: "failed", cause, disclosed: false, error: err },
                reason,
              ),
            ),
          };
        }
        return yield* fail(
          callError("provider_unavailable", {
            recovery: "retry",
            scope: "provider",
          }),
        );
      }
      terminalResponse = toProviderResponse(resultSent);
      if (hasPaidMeters(resultOp)) {
        terminalMeterOp = resultOp;
        terminalMeterInput = resultPrepared.input;
      }
    }

    if (terminalMeterOp !== undefined && terminalMeterInput !== undefined) {
      const meterOp = terminalMeterOp;
      const meterInput = terminalMeterInput;
      attempt.told(chargeOf(meterOp, meterInput, terminalResponse));
      yield* Effect.tryPromise(() =>
        attempt.meter(meterOp, meterInput, terminalResponse, operation),
      );
    } else {
      const told = chargeOf(operation, input, terminalResponse);
      if (told !== undefined) attempt.told(told);
      if (operation.usage !== undefined && !attempt.hasCharge) {
        yield* Effect.tryPromise(() =>
          attempt.meter(operation, input, terminalResponse),
        );
      }
    }

    const read = classify(operation, input, terminalResponse);
    attempt.observeManagedResponse(
      operation.key,
      terminalResponse.status,
      read.kind === "failed" ? read.error : undefined,
    );
    const body = withoutCost(operation, terminalResponse.body);

    if (read.kind === "no_result") {
      const outcome: Extract<AttemptOutcome, { kind: "no_result" }> = {
        kind: "no_result",
        disclosed: read.billed,
      };
      if (finishOnTerminal) {
        return {
          kind: "done" as const,
          result: yield* Effect.tryPromise(() => attempt.finishTask(outcome)),
        };
      }
      return {
        kind: "next" as const,
        call: yield* Effect.tryPromise(() => attempt.closeTask(outcome)),
        final: { kind: "no_result" as const },
      };
    }

    if (read.kind === "failed") {
      if (
        read.error === "credential_refused" ||
        read.error === "missing_scopes"
      ) {
        const authFailure = read.error;
        if (sending.kind === "duang") {
          return yield* fail(callError("internal_error"), "duang");
        }
        if (sending.kind === "connection") {
          return {
            kind: "done" as const,
            result: yield* Effect.tryPromise(() =>
              attempt.repairTask(
                {
                  kind: "failed",
                  cause: "provider",
                  disclosed: false,
                  error: callError("provider_rejected"),
                },
                authFailure,
              ),
            ),
          };
        }
        return yield* fail(
          callError("provider_rejected", {
            providerStatus: terminalResponse.status,
            providerResponse: body,
          }),
        );
      }
      if (read.error === "rate_limited") {
        return yield* fail(
          callError("rate_limited", {
            recovery: "retry",
            scope: "provider",
            ...(read.retryAfterS === undefined
              ? {}
              : { retryAfterS: read.retryAfterS }),
          }),
        );
      }
      if (read.error === "provider_unavailable") {
        return yield* fail(
          callError("provider_unavailable", {
            recovery: "retry",
            scope: "provider",
            providerStatus: terminalResponse.status,
          }),
        );
      }
      return yield* fail(
        callError("provider_rejected", {
          providerStatus: terminalResponse.status,
          providerResponse: body,
        }),
      );
    }

    if (outputProblems(operation, body).length > 0) {
      return yield* fail(
        callError("provider_unavailable", {
          recovery: "retry",
          scope: "provider",
          providerStatus: terminalResponse.status,
        }),
      );
    }

    let content: ResultContent;
    if (served !== undefined) {
      const output = capabilityOutputOf(
        operation,
        served.input,
        terminalResponse,
      );
      if (capabilityOutputProblems(served.capability, output).length > 0) {
        return yield* fail(
          callError("provider_unavailable", {
            recovery: "retry",
            scope: "provider",
            providerStatus: terminalResponse.status,
          }),
        );
      }
      let nextCursor: string | null | undefined;
      if (operation.pagination !== undefined) {
        const paged = evalRule(() => {
          nextRequest(providers, operation, input, terminalResponse);
          return pageAfter(operation, input, terminalResponse);
        });
        if (!paged.ok) {
          return yield* fail(
            callError("provider_unavailable", {
              recovery: "retry",
              scope: "provider",
              providerStatus: terminalResponse.status,
            }),
          );
        }
        const page = paged.value;
        nextCursor =
          page.kind === "last"
            ? null
            : yield* Effect.promise(() =>
                issueCursor(operation.key, page.set, {
                  capability: served.capability.name,
                  input: served.input,
                }),
              );
      }
      content = {
        output,
        ...(served.includeData ? { data: body } : {}),
        ...(nextCursor === undefined ? {} : { nextCursor }),
      };
    } else {
      const nextPage = attempt.paginationUnavailable
        ? undefined
        : nextRequest(providers, operation, input, terminalResponse);
      content = {
        http: {
          status: terminalResponse.status,
          headers: terminalResponse.headers,
        },
        data: body,
        ...(nextPage === undefined ? {} : { nextPage }),
      };
    }

    return {
      kind: "done" as const,
      result: yield* Effect.tryPromise(() =>
        attempt.finishTask({ kind: "succeeded" }, content),
      ),
    };
  });
}

/**
 * Runs one asynchronous attempt inside `runAttemptEffect` (capability or native):
 * submits the request, takes the fast path if the provider answered synchronously with no task id,
 * otherwise persists `pending` (with ephemeral `pendingTask` continuation state), polls up to
 * `waitMs` (returning `202 pending` once the inline wait budget elapses), and settles cleanly.
 */
export function runAsyncAttemptEffect<Tx>(
  attempt: InFlightAttempt<Tx>,
  context: AsyncAttemptContext<Tx>,
): Effect.Effect<AttemptStep, unknown> {
  return Effect.gen(function* () {
    const {
      services,
      teamId,
      sending,
      operation,
      input,
      served,
      waitMs,
      syncNow,
    } = context;
    const providers = context.providers ?? services.catalog;
    const rules = operation.async;
    if (rules === undefined) {
      throw new Error(`${operation.id} is not asynchronous`);
    }

    const submitSent = yield* sendSafe(services, {
      teamId,
      sending,
      request: context.request,
      timeoutMs: context.submitTimeoutMs,
    });

    attempt.observeNativeSubmit(submitSent);
    if (submitSent === undefined || submitSent.kind !== "response") {
      return yield* finishImmediate(attempt, operation, submitSent, context);
    }

    const submitResponse = toProviderResponse(submitSent);
    if (submitResponse.status < 200 || submitResponse.status >= 300) {
      return yield* finishImmediate(attempt, operation, submitSent, context);
    }

    const extracted = evalRule(() => taskOf(operation, input, submitResponse));
    if (!extracted.ok) {
      const err = callError("provider_unavailable", {
        recovery: "retry",
        scope: "provider",
        providerStatus: submitResponse.status,
      });
      const ended = attempt.end({
        kind: "failed",
        cause: "provider",
        disclosed: false,
        error: err,
      });
      if (served === undefined) {
        return {
          kind: "done" as const,
          result: yield* Effect.tryPromise(() =>
            attempt.settle(ended, { kind: "failed", error: err }),
          ),
        };
      }
      return {
        kind: "next" as const,
        call: yield* Effect.tryPromise(() => attempt.close(ended)),
        final: { kind: "failed" as const, error: err },
      };
    }
    const taskId = extracted.value;

    // Hybrid provider returned synchronous results directly on submit.
    if (taskId === undefined) {
      return yield* finishImmediate(attempt, operation, submitSent, context);
    }

    const pollOp = providerOperation(
      providers,
      operation.provider,
      rules.poll.operation,
    );
    const resultOp =
      rules.result === undefined
        ? undefined
        : providerOperation(
            providers,
            operation.provider,
            rules.result.operation,
          );
    if (
      pollOp === undefined ||
      (rules.result !== undefined && resultOp === undefined)
    ) {
      const err = callError("internal_error");
      const ended = attempt.end({
        kind: "failed",
        cause: "duang",
        disclosed: false,
        error: err,
      });
      if (served === undefined) {
        return {
          kind: "done" as const,
          result: yield* Effect.tryPromise(() =>
            attempt.settle(ended, { kind: "failed", error: err }),
          ),
        };
      }
      return {
        kind: "next" as const,
        call: yield* Effect.tryPromise(() => attempt.close(ended)),
        final: { kind: "failed" as const, error: err },
      };
    }

    // Meter any submit-time charge/provider cost (e.g. DataForSEO task_post) before accepting.
    attempt.observeManagedResponse(operation.key, submitResponse.status);
    attempt.told(chargeOf(operation, input, submitResponse));
    yield* Effect.tryPromise(() =>
      attempt.meter(operation, input, submitResponse),
    );

    const submittedAt = yield* syncNow;
    const intervalMs = rules.interval * 1000;
    const taskTimeoutMs =
      services.asyncTaskTimeoutMs ?? DEFAULT_ASYNC_TASK_TIMEOUT_MS;
    const taskDeadline = submittedAt + taskTimeoutMs;
    const inlineDeadline =
      waitMs === undefined
        ? taskDeadline
        : Math.min(taskDeadline, submittedAt + waitMs);
    const willPollInline =
      waitMs === undefined ||
      inlineDeadline >= taskDeadline ||
      submittedAt + intervalMs <= inlineDeadline;
    // Hold an inline lease while POST drives polling so concurrent GET calls do not race it.
    const initialPollAfter =
      waitMs !== undefined && willPollInline && inlineDeadline < taskDeadline
        ? Math.max(submittedAt + intervalMs, inlineDeadline + intervalMs)
        : submittedAt + intervalMs;

    yield* Effect.tryPromise(() =>
      attempt.accept(taskId, initialPollAfter, {
        input,
        ...(served === undefined
          ? {}
          : {
              capabilityInput: served.input,
              includeData: served.includeData,
            }),
      }),
    );

    if (!willPollInline) {
      return { kind: "done" as const, result: attempt.pendingResult() };
    }

    let nextWaitMs = intervalMs;
    while (true) {
      const beforeSleep = yield* syncNow;
      if (beforeSleep >= taskDeadline) {
        return yield* expirePending(attempt, context.canFallback);
      }
      if (
        waitMs !== undefined &&
        inlineDeadline < taskDeadline &&
        beforeSleep + nextWaitMs > inlineDeadline
      ) {
        yield* Effect.tryPromise(() =>
          attempt.pollAgain(beforeSleep + nextWaitMs),
        );
        return { kind: "done" as const, result: attempt.pendingResult() };
      }
      const sleepMs = Math.min(nextWaitMs, taskDeadline - beforeSleep);
      yield* Effect.sleep(Duration.millis(sleepMs));

      const now = yield* syncNow;
      if (now > taskDeadline) {
        return yield* expirePending(attempt, context.canFallback);
      }

      const step = yield* pollPendingOnceEffect({
        attempt,
        services,
        providers,
        teamId,
        sending,
        operation,
        pollOp,
        resultOp,
        input,
        taskId,
        served,
        finishOnTerminal: served === undefined,
        ...(waitMs !== undefined && inlineDeadline < taskDeadline
          ? { inlineLeaseUntil: inlineDeadline }
          : {}),
        taskDeadline,
        intervalMs,
        syncNow,
      });
      if (step.kind !== "still_running") return step;
      nextWaitMs = step.nextWaitMs;
    }
  });
}

/**
 * Stateless Pull-Advance for `GET /v1/calls/:callId`:
 * - Expires and settles holds if past `deadline`.
 * - Returns `pending` without calling upstream if `pollAfter` has not elapsed.
 * - Atomically claims the poll via optimistic lock (`Call.pollAgain`), polls upstream once,
 *   and settles/stores the terminal result if finished. Concurrent callers that lose the lock
 *   reload and return the latest state without duplicate upstream requests.
 */
export async function advancePendingCall<Tx>(
  services: ExecutionServices<Tx>,
  call: Call,
  at: number,
): Promise<CallResult | undefined> {
  if (call.status.kind !== "pending") {
    return resultOf(services.results, call, at);
  }

  const last = call.attempts.at(-1);
  if (at >= call.status.deadline) {
    const expired = call.expire(at);
    const lastExpired = expired.attempts.at(-1);
    const settlement = lastExpired?.settlement;
    const procurement = services.procurement;
    const inTransaction =
      lastExpired !== undefined &&
      isBilledCredential(lastExpired.credential) &&
      settlement?.kind === "settled" &&
      procurement !== undefined
        ? (tx: Tx, onCommitted: (fn: () => void | Promise<void>) => void) =>
            procurement.settle(
              {
                teamId: expired.teamId,
                callId: expired.id,
                attempt: expired.attempts.length - 1,
                held: lastExpired.hold,
                charged: settlement.teamCharge,
              },
              { tx, onCommitted },
            )
        : undefined;
    try {
      await services.calls.save(
        expired,
        call,
        inTransaction === undefined ? undefined : { inTransaction },
      );
      return resultOf(services.results, expired, at);
    } catch (error) {
      if (!(error instanceof CallConflict)) throw error;
      const latest = await services.calls.load(call.teamId, call.id);
      return latest === undefined
        ? undefined
        : resultOf(services.results, latest, at);
    }
  }

  const pendingTask = call.pendingTask;
  if (
    at < call.status.pollAfter ||
    pendingTask === undefined ||
    last === undefined ||
    last.operation === undefined ||
    last.end?.outcome.kind !== "accepted"
  ) {
    return call.result(at);
  }

  const providers =
    call.target.kind === "request"
      ? await services.nativeProviders(call.teamId)
      : services.catalog;
  const operation = providers.operation(last.operation);
  const rules = operation?.async;
  if (operation === undefined || rules === undefined) {
    return call.result(at);
  }
  const pollOp = providerOperation(
    providers,
    operation.provider,
    rules.poll.operation,
  );
  const resultOp =
    rules.result === undefined
      ? undefined
      : providerOperation(
          providers,
          operation.provider,
          rules.result.operation,
        );
  if (
    pollOp === undefined ||
    (rules.result !== undefined && resultOp === undefined)
  ) {
    return call.result(at);
  }

  let sending: Sending;
  if (last.credential.kind === "anonymous") {
    sending = { kind: "anonymous" };
  } else if (last.credential.kind === "duang") {
    sending = { kind: "duang", hold: last.hold };
  } else {
    const connections = await services.connections.load(
      call.teamId,
      last.provider,
    );
    const connectionId = last.credential.connectionId;
    const connection = connections.entries.find(
      (entry) => entry.id === connectionId,
    );
    if (connection === undefined || connection.state.kind === "deleted") {
      const failed = call.endTask(
        {
          outcome: {
            kind: "failed",
            cause: "duang",
            disclosed: false,
            error: callError("provider_rejected"),
          },
        },
        at,
      );
      try {
        await services.calls.save(failed, call);
        return resultOf(services.results, failed, at);
      } catch (error) {
        if (!(error instanceof CallConflict)) throw error;
        const latest = await services.calls.load(call.teamId, call.id);
        return latest === undefined
          ? undefined
          : resultOf(services.results, latest, at);
      }
    }
    if (connection.state.kind === "needs_authorization") {
      const link = await services.connectAccount(last.provider, connection.id);
      const closed = call.closeTask(
        {
          outcome: {
            kind: "failed",
            cause: "provider",
            disclosed: false,
            error: callError("provider_rejected"),
          },
        },
        at,
      );
      const needsUser = closed.finish(
        {
          kind: "needs_user_action",
          action: {
            kind: "connect_account",
            provider: last.provider,
            connection: connection.id,
            reason: connection.state.reason,
            ...link,
          },
        },
        at,
      );
      try {
        await services.calls.save(needsUser, call);
        return resultOf(services.results, needsUser, at);
      } catch (error) {
        if (!(error instanceof CallConflict)) throw error;
        const latest = await services.calls.load(call.teamId, call.id);
        return latest === undefined
          ? undefined
          : resultOf(services.results, latest, at);
      }
    }
    sending =
      last.credential.billed === true
        ? { kind: "connection", connection, hold: last.hold }
        : { kind: "connection", connection };
  }

  let served: ServedCapability | undefined;
  if (call.target.kind === "capability") {
    const capability = services.catalog.capability(call.target.capability);
    if (capability === undefined) return call.result(at);
    served = {
      capability,
      input: pendingTask.capabilityInput ?? {},
      includeData: pendingTask.includeData ?? false,
    };
  }

  const intervalMs = rules.interval * 1000;
  // Claim a lease spanning poll + terminal download so concurrent GETs cannot double-download;
  // if the task is still running, pollPendingOnceEffect shrinks pollAfter back to `intervalMs`.
  const claimLeaseMs = Math.max(intervalMs, CLAIM_LEASE_MS);
  const claimed = call.pollAgain(
    Math.min(at + claimLeaseMs, call.status.deadline),
    at,
  );
  try {
    await services.calls.save(claimed, call);
  } catch (error) {
    if (!(error instanceof CallConflict)) throw error;
    const latest = await services.calls.load(call.teamId, call.id);
    return latest === undefined
      ? undefined
      : resultOf(services.results, latest, at);
  }

  const attempt = InFlightAttempt.resume(services, claimed, {
    teamId: call.teamId,
    provider: last.provider,
    sending,
    ...(pendingTask.charge === undefined ? {} : { charge: pendingTask.charge }),
    ...(pendingTask.providerCharge === undefined
      ? {}
      : { providerCharge: pendingTask.providerCharge }),
  });
  const syncNow = Effect.sync(() => (services.now ?? Date.now)());
  try {
    const step = await Effect.runPromise(
      pollPendingOnceEffect({
        attempt,
        services,
        providers,
        teamId: call.teamId,
        sending,
        operation,
        pollOp,
        resultOp,
        input: pendingTask.input,
        taskId: last.end.outcome.taskId,
        served,
        finishOnTerminal: true,
        taskDeadline:
          claimed.status.kind === "pending" ? claimed.status.deadline : at,
        intervalMs,
        syncNow,
      }),
    );
    if (step.kind === "done") return step.result;
    return attempt.pendingResult();
  } catch (error) {
    if (!(error instanceof CallConflict)) throw error;
    const latest = await services.calls.load(call.teamId, call.id);
    return latest === undefined
      ? undefined
      : resultOf(services.results, latest, at);
  }
}
