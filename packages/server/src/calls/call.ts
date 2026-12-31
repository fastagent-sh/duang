import type { ProviderCost } from "@duang-ai/engine/cost";
import {
  type MicroUsd,
  sumMicroUsd,
  ZERO_MICRO_USD,
} from "@duang-ai/engine/money";
import {
  type Attempt,
  type AttemptOutcome,
  ended,
  type NewAttempt,
  replaceLast,
  summarize,
} from "./attempt";
import {
  type CallSnapshot,
  checkSnapshot,
  EXECUTION_MS,
  type Final,
  type NewCall,
  type PendingTask,
  RETENTION_MS,
  type Status,
  TASK_DEADLINE_MS,
} from "./call-snapshot";
import { callError } from "./error";
import type { WarningRef } from "./native-warnings";
import {
  assertResultContent,
  type CallId,
  type CallResult,
  type Cost,
  type ResultContent,
} from "./result";
import type { ServedBy, Target } from "./target";

/**
 * One call from the moment it is received. The record holds no input and no result content, so it
 * can be kept long after the result is gone.
 */
export class Call {
  readonly #snapshot: CallSnapshot;

  private constructor(snapshot: CallSnapshot) {
    this.#snapshot = snapshot;
  }

  static receive(given: NewCall, at: number): Call {
    return Call.restore({
      id: given.id,
      teamId: given.teamId,
      keyId: given.keyId,
      surface: given.surface,
      target: given.target,
      metadata: given.metadata ?? {},
      ...(given.idempotency === undefined
        ? {}
        : { idempotency: given.idempotency }),
      maxCost: given.maxCost,
      receivedAt: at,
      attempts: [],
      status: { kind: "running" },
      revision: 1,
    });
  }

  static restore(snapshot: CallSnapshot): Call {
    return new Call(checkSnapshot(snapshot));
  }

  snapshot(): CallSnapshot {
    return this.#snapshot;
  }
  get id(): CallId {
    return this.#snapshot.id;
  }
  /** What the call was made as: a key's id, or `grant:` and an approval's, which `Caller` says. */
  get keyId(): string {
    return this.#snapshot.keyId;
  }

  get teamId(): string {
    return this.#snapshot.teamId;
  }
  get target(): Target {
    return this.#snapshot.target;
  }
  get attempts(): readonly Attempt[] {
    return this.#snapshot.attempts;
  }
  get status(): Status {
    return this.#snapshot.status;
  }
  get pendingTask(): PendingTask | undefined {
    return this.#snapshot.pendingTask;
  }
  get receivedAt(): number {
    return this.#snapshot.receivedAt;
  }
  get revision(): number {
    return this.#snapshot.revision;
  }
  get idempotency(): CallSnapshot["idempotency"] {
    return this.#snapshot.idempotency;
  }

  get running(): boolean {
    return this.status.kind === "running";
  }

  /** Still being carried out, past the time it can take: the process that was is gone. */
  overdue(at: number): boolean {
    const anchor = this.attempts.at(-1)?.startedAt ?? this.receivedAt;
    return this.running && at >= anchor + EXECUTION_MS;
  }

  /** What the team paid, across attempts. */
  get charged(): MicroUsd {
    return sumMicroUsd(
      this.attempts.map((attempt) =>
        attempt.settlement?.kind === "settled"
          ? attempt.settlement.teamCharge
          : ZERO_MICRO_USD,
      ),
    );
  }

  /** Held and not yet settled: an attempt in flight, a running task, or an unknown outcome. */
  get reserved(): MicroUsd {
    return sumMicroUsd(
      this.attempts.map((attempt) =>
        attempt.settlement?.kind === "settled" ? ZERO_MICRO_USD : attempt.hold,
      ),
    );
  }

  /** When what the provider returned is no longer available. Absent until the call ends. */
  get resultUntil(): number | undefined {
    const { finishedAt } = this.#snapshot;
    return finishedAt === undefined ? undefined : finishedAt + RETENTION_MS;
  }

  get servedBy(): ServedBy | undefined {
    const { status, attempts } = this.#snapshot;
    const last = attempts.at(-1);
    if (
      last === undefined ||
      (status.kind !== "succeeded" && status.kind !== "no_result")
    )
      return undefined;
    return {
      provider: last.provider,
      ...(last.operation === undefined ? {} : { operation: last.operation }),
      credential: last.credential,
      ...(last.ignoredFilters === undefined
        ? {}
        : { ignoredFilters: last.ignoredFilters }),
    };
  }

  beginAttempt(
    given: NewAttempt,
    at: number,
    warnings?: readonly WarningRef[],
  ): Call {
    this.#expect("running", "begin an attempt");
    const last = this.attempts.at(-1);
    if (last !== undefined) {
      if (last.end === undefined) throw new Error("An attempt is in flight");
      // Only a miss, refusal, expiration, or timed-out read attempt lets another provider be asked;
      // anything else either has an answer or is still pending.
      if (
        last.end.outcome.kind !== "no_result" &&
        last.end.outcome.kind !== "failed" &&
        last.end.outcome.kind !== "expired" &&
        last.end.outcome.kind !== "unknown"
      )
        throw new Error(`No attempt follows ${last.end.outcome.kind}`);
    }
    const attempt: Attempt = {
      provider: given.provider,
      ...(given.operation === undefined ? {} : { operation: given.operation }),
      credential: given.credential,
      hold: given.hold,
      ...(given.ignoredFilters === undefined
        ? {}
        : { ignoredFilters: given.ignoredFilters }),
      startedAt: at,
    };
    // The payer is known only after receipt. Save advisory codes with the first
    // attempt so idempotent replays and pending calls see the same warnings.
    return this.#next({
      attempts: [...this.attempts, attempt],
      ...(this.target.kind === "request" && warnings?.length
        ? { target: { ...this.target, warnings } }
        : {}),
    });
  }

  /** Records how the attempt in flight ended. An accepted task makes the call pending. */
  endAttempt(
    given: {
      readonly outcome: AttemptOutcome;
      readonly charge?: MicroUsd;
      readonly providerCharge?: ProviderCost;
      readonly pendingTask?: PendingTask;
    },
    at: number,
  ): Call {
    this.#expect("running", "end an attempt");
    const last = this.attempts.at(-1);
    if (last === undefined || last.end !== undefined)
      throw new Error("No attempt is in flight");
    const { pendingTask, ...endGiven } = given;
    const attempts = replaceLast(
      this.attempts,
      ended(last, { at, ...endGiven }),
    );
    return given.outcome.kind === "accepted"
      ? this.#next({
          attempts,
          status: {
            kind: "pending",
            pollAfter: given.outcome.pollAfter,
            deadline: at + TASK_DEADLINE_MS,
          },
          ...(pendingTask === undefined ? {} : { pendingTask }),
        })
      : this.#next({ attempts });
  }

  finish(final: Final, at: number): Call {
    this.#expect("running", "finish");
    const last = this.attempts.at(-1);
    if (last !== undefined && last.end === undefined)
      throw new Error("An attempt is in flight");
    return this.#next({ status: final, finishedAt: at });
  }

  /** Moves the next check of a running task later, to when the provider says to ask again. */
  pollAgain(pollAfter: number, at: number): Call {
    const status = this.#expect("pending", "poll again");
    if (at >= status.deadline)
      throw new Error("The task is past its deadline; expire the call");
    if (pollAfter < at) throw new Error("The next check cannot be in the past");
    return this.#next({
      status: { kind: "pending", pollAfter, deadline: status.deadline },
    });
  }

  /** The task ended in a way the call can see; the call ends with it. */
  endTask(
    given: {
      readonly outcome: Extract<
        AttemptOutcome,
        { kind: "succeeded" | "no_result" | "failed" | "received" | "expired" }
      >;
      readonly charge?: MicroUsd;
      readonly providerCharge?: ProviderCost;
    },
    at: number,
  ): Call {
    const status = this.#expect("pending", "end a task");
    const { outcome } = given;
    if (outcome.kind !== "expired" && at >= status.deadline)
      throw new Error("The task is past its deadline; expire the call");
    const last = this.attempts.at(-1);
    if (last === undefined) throw new Error("A pending call has an attempt");
    const endFields =
      outcome.kind === "expired" ? { at, outcome } : { at, ...given };
    return this.#next({
      attempts: replaceLast(this.attempts, ended(last, endFields)),
      status:
        outcome.kind === "expired"
          ? { kind: "failed", error: callError("call_expired") }
          : outcome.kind === "failed"
            ? { kind: "failed", error: outcome.error }
            : {
                kind: outcome.kind === "received" ? "succeeded" : outcome.kind,
              },
      finishedAt: at,
    });
  }

  /**
   * Ends a pending asynchronous task attempt and returns the call to `running` so capability
   * execution can fall back to the next provider.
   */
  closeTask(
    given: {
      readonly outcome: Extract<
        AttemptOutcome,
        { kind: "no_result" | "failed" | "expired" }
      >;
      readonly charge?: MicroUsd;
      readonly providerCharge?: ProviderCost;
    },
    at: number,
  ): Call {
    const status = this.#expect("pending", "close a task");
    const { outcome } = given;
    if (outcome.kind !== "expired" && at >= status.deadline)
      throw new Error("The task is past its deadline; expire the call");
    const last = this.attempts.at(-1);
    if (last === undefined) throw new Error("A pending call has an attempt");
    const endFields =
      outcome.kind === "expired" ? { at, outcome } : { at, ...given };
    return this.#next({
      attempts: replaceLast(this.attempts, ended(last, endFields)),
      status: { kind: "running" },
    });
  }

  /** The deadline passed with no end observed: the call fails, the team is not charged, nothing is resubmitted. */
  expire(at: number): Call {
    const status = this.#expect("pending", "expire");
    if (at < status.deadline)
      throw new Error("The task is not past its deadline");
    const last = this.attempts.at(-1);
    if (last === undefined) throw new Error("A pending call has an attempt");
    return this.#next({
      attempts: replaceLast(
        this.attempts,
        ended(last, { at, outcome: { kind: "expired" } }),
      ),
      status: { kind: "failed", error: callError("call_expired") },
      finishedAt: at,
    });
  }

  /**
   * Ends a call whose process died or was interrupted. An attempt in flight may have reached the
   * provider, so it is recorded as unknown; by default its hold settles to zero charge (pass
   * `{ unsettled: true }` only when no billing transaction can run yet, such as `endedIfOverdue`
   * or a settlement rollback fallback).
   */
  abandon(at: number, options?: { readonly unsettled?: boolean }): Call {
    if (this.status.kind !== "running" && this.status.kind !== "pending")
      throw new Error(`Cannot abandon a call that is ${this.status.kind}`);
    const last = this.attempts.at(-1);
    const attempts =
      last !== undefined &&
      (last.end === undefined || last.end.outcome.kind === "accepted")
        ? replaceLast(
            this.attempts,
            ended(last, { at, outcome: { kind: "unknown" } }, options),
          )
        : this.attempts;
    const outcome = attempts.at(-1)?.end?.outcome;
    const status: Final =
      outcome?.kind === "succeeded" || outcome?.kind === "received"
        ? { kind: "succeeded" }
        : outcome?.kind === "failed"
          ? { kind: "failed", error: outcome.error }
          : outcome?.kind === "unknown"
            ? { kind: "failed", error: callError("outcome_unknown") }
            : { kind: "failed", error: callError("internal_error") };
    return this.#next({ attempts, status, finishedAt: at });
  }

  /**
   * Resolves any attempt whose `unknown` outcome was left `unresolved` (for example from a crash
   * abandoned via `endedIfOverdue`, a rolled-back settlement, or pre-fix legacy rows) to a full
   * zero-charge refund so a sweeper can settle its hold in the same transaction.
   */
  resolveUnknownHolds(): {
    readonly call: Call;
    readonly resolvedIndices: readonly number[];
  } {
    const resolvedIndices: number[] = [];
    const attempts = this.attempts.map((attempt, index) => {
      if (
        attempt.end?.outcome.kind === "unknown" &&
        attempt.settlement?.kind === "unresolved"
      ) {
        resolvedIndices.push(index);
        return ended(attempt, attempt.end);
      }
      return attempt;
    });
    if (resolvedIndices.length === 0) {
      return { call: this, resolvedIndices };
    }
    return { call: this.#next({ attempts }), resolvedIndices };
  }

  /**
   * The call as the caller sees it. `content` is what the provider returned, from wherever it is
   * kept; content that is no longer there is reported as expired.
   */
  result(
    at: number,
    options: {
      readonly content?: ResultContent;
      readonly balance?: MicroUsd;
    } = {},
  ): CallResult {
    const { status } = this.#snapshot;
    if (options.content !== undefined) {
      assertResultContent(this.target, options.content);
      const end = this.attempts.at(-1)?.end;
      if (
        end?.outcome.kind === "received" &&
        options.content.http?.status !== end.outcome.status
      )
        throw new Error(
          "Response content does not match the recorded HTTP status",
        );
    }
    const providerCharges = this.attempts.flatMap((attempt) =>
      attempt.end?.providerCharge === undefined
        ? []
        : [{ provider: attempt.provider, ...attempt.end.providerCharge }],
    );
    const cost: Cost = {
      charged: this.charged,
      ...(providerCharges.length === 0 ? {} : { providerCharges }),
      ...(status.kind === "pending" || status.kind === "running"
        ? { reserved: this.reserved }
        : {}),
      ...(options.balance === undefined ? {} : { balance: options.balance }),
    };
    const common = {
      callId: this.id,
      target: this.target,
      ...(Object.keys(this.#snapshot.metadata).length === 0
        ? {}
        : { metadata: this.#snapshot.metadata }),
      cost,
      ...(this.#routed() ? { attempts: this.attempts.map(summarize) } : {}),
    };
    const servedBy = this.servedBy;
    switch (status.kind) {
      case "running":
        // To the caller a call being carried out is one that has not answered yet.
        return {
          ...common,
          state: "pending",
          pollAfterS: 1,
          expiresAt:
            (this.attempts.at(-1)?.startedAt ?? this.receivedAt) + EXECUTION_MS,
        };
      case "pending":
        return {
          ...common,
          state: "pending",
          ...(this.target.kind === "request" && options.content !== undefined
            ? options.content
            : {}),
          pollAfterS: Math.max(0, Math.ceil((status.pollAfter - at) / 1000)),
          expiresAt: status.deadline,
        };
      case "succeeded": {
        if (servedBy === undefined) throw new Error("A success has an attempt");
        const until = this.resultUntil ?? 0;
        return {
          ...common,
          state: "succeeded",
          servedBy,
          ...(at < until && options.content !== undefined
            ? options.content
            : { resultExpired: true as const }),
        };
      }
      case "no_result":
        if (servedBy === undefined) throw new Error("A miss has an attempt");
        return { ...common, state: "no_result", servedBy };
      case "needs_user_action":
        return {
          ...common,
          state: "needs_user_action",
          userAction: status.action,
        };
      case "failed":
        return { ...common, state: "failed", error: status.error };
    }
  }

  /** Calls routed across providers show each attempt; the attempts of anything else are one. */
  #routed(): boolean {
    const { target, attempts } = this.#snapshot;
    return attempts.length > 0 && target.kind === "capability";
  }

  #expect<K extends Status["kind"]>(
    kind: K,
    action: string,
  ): Extract<Status, { kind: K }> {
    const { status } = this.#snapshot;
    if (status.kind !== kind)
      throw new Error(`Cannot ${action} a call that is ${status.kind}`);
    return status as Extract<Status, { kind: K }>;
  }

  #next(change: Partial<CallSnapshot>): Call {
    const nextStatus = change.status ?? this.#snapshot.status;
    const { pendingTask: _cleared, ...withoutPending } = this.#snapshot;
    const base =
      nextStatus.kind === "pending" ? this.#snapshot : withoutPending;
    return Call.restore({
      ...base,
      ...change,
      revision: this.#snapshot.revision + 1,
    });
  }
}
