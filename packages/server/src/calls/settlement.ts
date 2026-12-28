import {
  isMicroUsd,
  type MicroUsd,
  subtractMicroUsd,
  ZERO_MICRO_USD,
} from "@duang-ai/engine/money";

/** Whose credential served the call; only duang's is paid for by the team through a hold. */
export type Payer = "duang" | "team" | "none";

export type BillingOutcome =
  | { readonly kind: "succeeded" }
  /** `disclosed`: the operation says a miss is billed, so the team knew before calling. */
  | { readonly kind: "no_result"; readonly disclosed: boolean }
  | {
      readonly kind: "failed";
      readonly cause: "duang" | "provider" | "caller";
      /** The operation said beforehand that this kind of caller error is billed. */
      readonly disclosed: boolean;
    }
  /** The request went out and no answer came back, so what the provider did is not known. */
  | { readonly kind: "unknown" }
  /** An asynchronous task never reached an observable end before its deadline. */
  | { readonly kind: "expired" };

export type Settlement =
  | {
      readonly kind: "settled";
      /** What the team pays: the hold, and what the attempt used beyond it. */
      readonly teamCharge: MicroUsd;
      /** What of the hold goes back to the team's balance; none when the attempt used all of it. */
      readonly refund: MicroUsd;
    }
  /** Keep the hold and do not settle; the call is not resubmitted on its own. */
  | { readonly kind: "unresolved" };

/**
 * What the team pays for an attempt, from what the deployment asked for what it used. This is what
 * the server promises every caller, whoever prices the call: the team pays what the attempt used,
 * never for a failure it did not cause or was not warned of, and never for an outcome nobody knows.
 * What the hold does not cover is still the team's: the hold is what is reserved before the call,
 * from what the input allows, and what a call used can be more than that (a page that is longer
 * than the most that was reserved for). The deployment takes the rest from the team's funds.
 */
export function settleCharge(given: {
  readonly payer: Payer;
  readonly hold: MicroUsd;
  /** What the deployment asked for what the attempt used. */
  readonly charge: MicroUsd;
  readonly outcome: BillingOutcome;
}): Settlement {
  const { payer, hold, charge, outcome } = given;
  if (!isMicroUsd(hold) || !isMicroUsd(charge))
    throw new Error("Invalid amount");
  if (payer !== "duang" && (hold !== 0 || charge !== 0))
    throw new Error("Only duang credentials are charged for");
  if (outcome.kind === "unknown" || outcome.kind === "expired") {
    // Nothing was observed, so nothing was used that the team could be charged for.
    if (charge !== 0) throw new Error("An unobserved outcome has no charge");
    return { kind: "settled", teamCharge: ZERO_MICRO_USD, refund: hold };
  }
  const billable =
    payer === "duang" &&
    (outcome.kind === "succeeded" ||
      (outcome.kind === "no_result" && outcome.disclosed) ||
      (outcome.kind === "failed" &&
        outcome.cause === "caller" &&
        outcome.disclosed));
  const teamCharge = billable ? charge : ZERO_MICRO_USD;
  return {
    kind: "settled",
    teamCharge,
    refund: subtractMicroUsd(hold, teamCharge),
  };
}
