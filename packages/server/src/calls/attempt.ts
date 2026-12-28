import type { ProviderCost } from "@duang-ai/engine/cost";
import { type MicroUsd, ZERO_MICRO_USD } from "@duang-ai/engine/money";
import { assertError, type CallError } from "./error";
import { nonBlank, timestamp } from "./invariant";
import type { AttemptSummary } from "./result";
import {
  type BillingOutcome,
  type Payer,
  type Settlement,
  settleCharge,
} from "./settlement";
import { type Credential, isBilledCredential } from "./target";

export type ResponseBilling = Extract<
  BillingOutcome,
  { kind: "succeeded" | "no_result" | "failed" }
>;

export type AttemptOutcome =
  | {
      readonly kind: "received";
      readonly status: number;
      readonly billing: ResponseBilling;
    }
  | { readonly kind: "succeeded" }
  /** `disclosed`: the operation says a miss is billed. */
  | { readonly kind: "no_result"; readonly disclosed: boolean }
  | {
      readonly kind: "failed";
      readonly cause: "duang" | "provider" | "caller";
      readonly disclosed: boolean;
      readonly error: CallError;
    }
  /** The request went out and nothing came back. */
  | { readonly kind: "unknown" }
  /** An asynchronous task was never seen to end before its deadline. */
  | { readonly kind: "expired" }
  /** The provider took an asynchronous task; the call waits for it. */
  | {
      readonly kind: "accepted";
      readonly taskId: string;
      readonly pollAfter: number;
    };

export interface AttemptEnd {
  readonly at: number;
  readonly outcome: AttemptOutcome;
  /**
   * What the deployment asked for what the attempt used, when the attempt was made with its own
   * account; the team pays it only as far as `settleCharge` says.
   */
  readonly charge?: MicroUsd;
  /**
   * What the provider said, in its response, it charged the team's own account. Only an attempt
   * made with the team's connection has one: what another account was charged is not the team's.
   */
  readonly providerCharge?: ProviderCost;
}

/** One try against one provider. */
export interface Attempt {
  readonly provider: string;
  /** Absent for a native request that matched no operation. */
  readonly operation?: string;
  readonly credential: Credential;
  /** Held before sending; only a duang credential holds anything. */
  readonly hold: MicroUsd;
  readonly ignoredFilters?: readonly string[];
  readonly startedAt: number;
  readonly end?: AttemptEnd;
  /** Derived from `end` by `settleCharge`; absent while the attempt is open or its task is running. */
  readonly settlement?: Settlement;
}

export type NewAttempt = Pick<
  Attempt,
  "provider" | "operation" | "credential" | "hold" | "ignoredFilters"
>;

export function replaceLast(
  attempts: readonly Attempt[],
  last: Attempt,
): readonly Attempt[] {
  return [...attempts.slice(0, -1), last];
}

function payerOf(credential: Credential): Payer {
  if (isBilledCredential(credential)) return "duang";
  return credential.kind === "connection" ? "team" : "none";
}

/** What the team pays is decided here from the end, so a stored settlement can never disagree with it. */
export function settlementOf(
  attempt: Attempt,
  end: AttemptEnd,
): Settlement | undefined {
  if (end.outcome.kind === "accepted") return undefined;
  return settleCharge({
    payer: payerOf(attempt.credential),
    hold: attempt.hold,
    charge: end.charge ?? ZERO_MICRO_USD,
    outcome:
      end.outcome.kind === "received" ? end.outcome.billing : end.outcome,
  });
}

export function ended(
  attempt: Attempt,
  end: AttemptEnd,
  options?: { readonly unsettled?: boolean },
): Attempt {
  const { settlement: _, ...open } = attempt;
  const settlement =
    end.outcome.kind === "unknown" && options?.unsettled === true
      ? ({ kind: "unresolved" } as const)
      : settlementOf(attempt, end);
  return { ...open, end, ...(settlement === undefined ? {} : { settlement }) };
}

export function summarize(attempt: Attempt): AttemptSummary {
  const kind = attempt.end?.outcome.kind;
  return {
    provider: attempt.provider,
    state:
      kind === undefined || kind === "accepted"
        ? "pending"
        : kind === "received"
          ? "succeeded"
          : kind,
    charged:
      attempt.settlement?.kind === "settled"
        ? attempt.settlement.teamCharge
        : ZERO_MICRO_USD,
    ...(attempt.end?.outcome.kind === "failed"
      ? { error: attempt.end.outcome.error.code }
      : {}),
    ...(attempt.end?.providerCharge === undefined
      ? {}
      : { providerCharge: attempt.end.providerCharge }),
  };
}

/** A decimal string, as `ProviderCost` has it, and a lower-case unit. */
export function checkProviderCharge(charge: ProviderCost): void {
  if (
    typeof charge.amount !== "string" ||
    !/^(?:0|[1-9][0-9]*)(?:\.[0-9]*[1-9])?$/.test(charge.amount) ||
    typeof charge.unit !== "string" ||
    !/^[a-z][a-z_]*$/.test(charge.unit)
  )
    throw new Error("Invalid provider charge");
}

export function checkOutcome(outcome: AttemptOutcome): void {
  switch (outcome.kind) {
    case "received": {
      if (
        !Number.isInteger(outcome.status) ||
        outcome.status < 200 ||
        outcome.status > 599
      )
        throw new Error("Invalid provider HTTP status");
      const billing = outcome.billing;
      if (
        !billing ||
        !["succeeded", "no_result", "failed"].includes(billing.kind)
      )
        throw new Error(
          "A received response requires an observed billing outcome",
        );
      if (
        billing.kind === "no_result" &&
        typeof billing.disclosed !== "boolean"
      )
        throw new Error("Invalid billing disclosure");
      if (
        billing.kind === "failed" &&
        (!["duang", "provider", "caller"].includes(billing.cause) ||
          typeof billing.disclosed !== "boolean")
      )
        throw new Error("Invalid billing failure");
      return;
    }
    case "no_result":
      if (typeof outcome.disclosed !== "boolean")
        throw new Error("Invalid outcome");
      return;
    case "failed":
      if (
        !["duang", "provider", "caller"].includes(outcome.cause) ||
        typeof outcome.disclosed !== "boolean"
      )
        throw new Error("Invalid outcome");
      assertError(outcome.error);
      return;
    case "accepted":
      nonBlank(outcome.taskId, "task id");
      timestamp(outcome.pollAfter);
      return;
    case "succeeded":
    case "unknown":
    case "expired":
      return;
    default:
      throw new Error("Invalid outcome");
  }
}

export function sameSettlement(
  a: Settlement | undefined,
  b: Settlement | undefined,
): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.kind === "unresolved" || b.kind === "unresolved")
    return a.kind === b.kind;
  return a.teamCharge === b.teamCharge && a.refund === b.refund;
}

export function checkCredential(credential: Credential): void {
  switch (credential.kind) {
    case "connection":
      nonBlank(credential.connectionId, "connection");
      if (credential.account !== undefined)
        nonBlank(credential.account, "account");
      if (credential.billed !== undefined && credential.billed !== true)
        throw new Error("Invalid credential");
      return;
    case "duang":
    case "anonymous":
      return;
    default:
      throw new Error("Invalid credential");
  }
}
