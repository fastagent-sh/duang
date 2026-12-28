import type { Call } from "./call";
import type { CallError, UserAction } from "./error";
import type { CallResult } from "./result";
import type { ServedBy } from "./target";

/** A call in a team's history: what became of it, without what the provider returned. */
export type CallSummary = Pick<
  CallResult,
  "callId" | "target" | "metadata" | "cost" | "attempts"
> & {
  readonly createdAt: number;
  readonly finishedAt?: number;
  /** What it was made as, for the team's people to be told who made it. */
  readonly keyId: string;
} & (
    | { readonly state: "succeeded"; readonly servedBy: ServedBy }
    | { readonly state: "no_result"; readonly servedBy: ServedBy }
    | { readonly state: "pending"; readonly expiresAt: number }
    | { readonly state: "needs_user_action"; readonly userAction: UserAction }
    | { readonly state: "failed"; readonly error: CallError }
  );

/**
 * The call as its history shows it. One that is still being carried out long after it could be is
 * shown as the call that reading it would make it: this stores nothing.
 */
export function summaryOf(call: Call, at: number): CallSummary {
  const shown = call.overdue(at) ? call.abandon(at) : call;
  const result = shown.result(at);
  const { finishedAt } = shown.snapshot();
  const common = {
    callId: result.callId,
    target: result.target,
    ...(result.metadata === undefined ? {} : { metadata: result.metadata }),
    cost: result.cost,
    ...(result.attempts === undefined ? {} : { attempts: result.attempts }),
    createdAt: shown.receivedAt,
    keyId: shown.keyId,
    ...(finishedAt === undefined ? {} : { finishedAt }),
  };
  switch (result.state) {
    case "succeeded":
      return { ...common, state: result.state, servedBy: result.servedBy };
    case "no_result":
      return { ...common, state: result.state, servedBy: result.servedBy };
    case "pending":
      return { ...common, state: result.state, expiresAt: result.expiresAt };
    case "needs_user_action":
      return { ...common, state: result.state, userAction: result.userAction };
    case "failed":
      return { ...common, state: result.state, error: result.error };
  }
}
