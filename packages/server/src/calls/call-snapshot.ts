import type { ProviderCost } from "@duang-ai/engine/cost";
import type { Input, Json } from "@duang-ai/engine/definition";
import { CALL_ID_PATTERN } from "@duang-ai/engine/ids";
import { isMicroUsd, type MicroUsd } from "@duang-ai/engine/money";
import {
  type Attempt,
  checkCredential,
  checkOutcome,
  checkProviderCharge,
  sameSettlement,
  settlementOf,
} from "./attempt";
import {
  assertError,
  assertUserAction,
  type CallError,
  type UserAction,
} from "./error";
import { nonBlank, timestamp } from "./invariant";
import type { CallId } from "./result";
import { assertTarget, isBilledCredential, type Target } from "./target";

const DAY = 24 * 60 * 60 * 1000;
/** How long what the provider returned stays available, counted from the end of the call. */
export const RETENTION_MS = DAY;
/**
 * How long a call that is being carried out may stay in `running` before its process is taken to
 * have died. Kept strictly above single-attempt timeouts (`45s`) and `SYNC_BUDGET_MS` (`55s`).
 */
export const EXECUTION_MS = 90 * 1000;
/** How long a submitted asynchronous task is waited for. */
export const TASK_DEADLINE_MS = DAY;

/** How a call can end. */
export type Final =
  | { readonly kind: "succeeded" }
  | { readonly kind: "no_result" }
  | { readonly kind: "failed"; readonly error: CallError }
  | { readonly kind: "needs_user_action"; readonly action: UserAction };

export type Status =
  | { readonly kind: "running" }
  | {
      readonly kind: "pending";
      readonly pollAfter: number;
      readonly deadline: number;
    }
  | Final;

/**
 * Ephemeral continuation context for a `pending` asynchronous task so any stateless instance can
 * advance it on `GET /v1/calls/:callId`. Cleared to `undefined` as soon as the call leaves
 * `pending` (never holds credentials).
 */
export interface PendingTask {
  readonly input: Input;
  readonly capabilityInput?: Readonly<Record<string, Json>>;
  readonly includeData?: boolean;
  /** Submit-time billed charge (e.g. DataForSEO task_post) already metered when accepted. */
  readonly charge?: MicroUsd;
  /** Submit-time provider-reported cost on a team connection, if any. */
  readonly providerCharge?: ProviderCost;
}

export interface CallSnapshot {
  readonly id: CallId;
  readonly teamId: string;
  /** The API key the call was made with. */
  readonly keyId: string;
  readonly surface: "api" | "proxy";
  readonly target: Target;
  readonly metadata: Readonly<Record<string, string>>;
  readonly idempotency?: {
    readonly key: string;
    /** Of everything the caller sent except the key; see `fingerprintOf`. */
    readonly fingerprint: string;
  };
  /** The most this call may spend, across every provider tried. */
  readonly maxCost: MicroUsd;
  readonly receivedAt: number;
  readonly attempts: readonly Attempt[];
  readonly status: Status;
  readonly pendingTask?: PendingTask;
  readonly finishedAt?: number;
  /** Incremented by every change; persistence updates only if the stored revision is still the one that was loaded. */
  readonly revision: number;
}

export interface NewCall {
  readonly id: CallId;
  readonly teamId: string;
  readonly keyId: string;
  readonly surface: "api" | "proxy";
  readonly target: Target;
  readonly metadata?: Readonly<Record<string, string>>;
  readonly idempotency?: CallSnapshot["idempotency"];
  readonly maxCost: MicroUsd;
}

export function checkSnapshot(input: CallSnapshot): CallSnapshot {
  const s = freeze(structuredClone(input));
  if (!CALL_ID_PATTERN.test(s.id)) throw new Error("Invalid call id");
  nonBlank(s.teamId, "team");
  nonBlank(s.keyId, "key");
  if (s.surface !== "api" && s.surface !== "proxy")
    throw new Error("Invalid surface");
  assertTarget(s.target);
  checkMetadata(s.metadata);
  if (s.idempotency !== undefined) {
    nonBlank(s.idempotency.key, "idempotency key");
    nonBlank(s.idempotency.fingerprint, "fingerprint");
  }
  if (!isMicroUsd(s.maxCost)) throw new Error("Invalid cost limit");
  timestamp(s.receivedAt);
  if (!Number.isSafeInteger(s.revision) || s.revision < 1)
    throw new Error("Invalid revision");
  checkAttempts(s);
  checkStatus(s);
  return s;
}

function checkAttempts(s: CallSnapshot): void {
  if (s.target.kind === "request" && s.attempts.length > 1)
    throw new Error("A request is sent once, and not routed within a call");
  let exposure = 0;
  let clock = s.receivedAt;
  for (const [i, attempt] of s.attempts.entries()) {
    const last = i === s.attempts.length - 1;
    nonBlank(attempt.provider, "provider");
    if (attempt.operation !== undefined)
      nonBlank(attempt.operation, "operation");
    checkCredential(attempt.credential);
    if (
      !isMicroUsd(attempt.hold) ||
      (attempt.hold > 0 && !isBilledCredential(attempt.credential))
    )
      throw new Error("Only a billed credential holds funds");
    timestamp(attempt.startedAt);
    if (attempt.startedAt < clock) throw new Error("Attempts are out of order");
    clock = attempt.startedAt;
    const { end } = attempt;
    if (end === undefined) {
      if (!last || attempt.settlement !== undefined)
        throw new Error("Only the last attempt can be open");
    } else {
      timestamp(end.at);
      if (
        end.at < attempt.startedAt ||
        (end.charge !== undefined && !isMicroUsd(end.charge))
      )
        throw new Error("Invalid attempt end");
      // Only a billed attempt (deployment account or deployment-billed OAuth app) is charged for.
      if (end.charge !== undefined && !isBilledCredential(attempt.credential))
        throw new Error("Only a billed credential is charged for");
      if (end.providerCharge !== undefined) {
        checkProviderCharge(end.providerCharge);
        // What another account was charged is not the team's to be told.
        if (
          attempt.credential.kind !== "connection" ||
          attempt.credential.billed === true
        )
          throw new Error("Only a team's own connection has a provider charge");
      }
      clock = end.at;
      checkOutcome(end.outcome);
      // A request that is one of the provider's operations is read by the operation's rules, and
      // one that is none by its HTTP status alone.
      const unlisted =
        s.target.kind === "request" && s.target.operation === undefined;
      if (end.outcome.kind === "received" && !unlisted)
        throw new Error(
          "Only a request that is no operation records an HTTP response outcome",
        );
      if (unlisted) {
        if (
          end.outcome.kind === "succeeded" ||
          end.outcome.kind === "no_result"
        )
          throw new Error(
            "A request that is no operation records its HTTP status, not an outcome",
          );
        if (
          end.outcome.kind === "accepted" &&
          !isBilledCredential(attempt.credential)
        )
          throw new Error(
            "Only duang credentials track a native asynchronous task",
          );
      }
      const { kind } = end.outcome;
      if (kind === "accepted") {
        if (
          !last ||
          s.status.kind !== "pending" ||
          attempt.settlement !== undefined
        )
          throw new Error(
            "Only the last attempt of a pending call is accepted",
          );
      } else if (
        // Allow `unresolved` on `unknown` outcomes for historical rows, crash-abandoned calls
        // (`endedIfOverdue`), and settlement rollback fallbacks until `settleOrphanedCalls` sweeps them.
        !(kind === "unknown" && attempt.settlement?.kind === "unresolved") &&
        !sameSettlement(attempt.settlement, settlementOf(attempt, end))
      ) {
        throw new Error("Settlement does not follow from the attempt");
      }
      if (
        !last &&
        kind !== "no_result" &&
        kind !== "failed" &&
        kind !== "expired" &&
        kind !== "unknown"
      )
        throw new Error(`No attempt follows ${kind}`);
    }
    // A settled attempt took from the call's limit what it held and used; what it used beyond its
    // hold was not held, so it cannot have been refused.
    exposure +=
      attempt.settlement?.kind === "settled"
        ? Math.min(attempt.settlement.teamCharge, attempt.hold)
        : attempt.hold;
  }
  if (exposure > s.maxCost)
    throw new Error("The attempts hold more than the call may spend");
}

function checkStatus(s: CallSnapshot): void {
  const { status, attempts } = s;
  const last = attempts.at(-1);
  if (status.kind !== "pending" && s.pendingTask !== undefined)
    throw new Error("Only a pending call carries pending task state");
  if (status.kind === "running") {
    if (s.finishedAt !== undefined)
      throw new Error("A running call has not finished");
    return;
  }
  if (status.kind === "pending") {
    const end = last?.end;
    if (end?.outcome.kind !== "accepted" || s.finishedAt !== undefined)
      throw new Error("A pending call waits on an accepted task");
    if (
      status.deadline !== end.at + TASK_DEADLINE_MS ||
      status.pollAfter < end.at ||
      status.pollAfter > status.deadline
    )
      throw new Error("Invalid task schedule");
    return;
  }
  if (s.finishedAt === undefined) throw new Error("A finished call has an end");
  timestamp(s.finishedAt);
  if (s.finishedAt < (last?.end?.at ?? s.receivedAt))
    throw new Error("A call cannot finish before its last attempt");
  if (last !== undefined && last.end === undefined)
    throw new Error("A finished call has no attempt in flight");
  const outcome = last?.end?.outcome.kind;
  switch (status.kind) {
    case "succeeded":
    case "no_result":
      if ((outcome === "received" ? "succeeded" : outcome) !== status.kind)
        throw new Error(
          `A call that ${status.kind} ends on an attempt that did`,
        );
      return;
    case "failed": {
      assertError(status.error);
      if (outcome === "succeeded" || outcome === "received")
        throw new Error("A call whose last attempt succeeded did not fail");
      if ((outcome === "unknown") !== (status.error.code === "outcome_unknown"))
        throw new Error("An unknown outcome is reported as one, and only then");
      if ((outcome === "expired") !== (status.error.code === "call_expired"))
        throw new Error("An expired task is reported as one, and only then");
      return;
    }
    case "needs_user_action":
      assertUserAction(status.action);
      if (
        outcome === "succeeded" ||
        outcome === "received" ||
        outcome === "unknown" ||
        outcome === "expired"
      )
        throw new Error("This outcome does not hand the call to a person");
      return;
  }
}

function checkMetadata(metadata: Readonly<Record<string, string>>): void {
  const entries = Object.entries(metadata);
  if (entries.length > 5) throw new Error("At most 5 metadata pairs");
  for (const [key, value] of entries)
    if (
      !/^[a-z0-9_]{1,32}$/.test(key) ||
      typeof value !== "string" ||
      value.length > 128
    )
      throw new Error("Invalid metadata");
}

function freeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
