import type { ProviderCost } from "@duang-ai/engine/cost";
import type { Quantities } from "@duang-ai/engine/metering";
import type { MicroUsd } from "@duang-ai/engine/money";

/**
 * How a deployment serves a call with its own supplier account, for a team that has none of its
 * own, and charges the team for it. The server never prices anything: it asks here what a call
 * costs, and holds what is answered to what it promises callers. What is held before an attempt is
 * sent, from what its input allows, is within the caller's limit; the attempt is charged what it
 * used, which can be more than it held; a failure the team did not cause is never charged, and an
 * outcome nobody knows is never settled.
 *
 * Only an operation whose definition meters it is ever offered here, never a native request. A
 * deployment without this serves teams with their own connections and free routes alone. The
 * deployment's own secrets are given to the credential service apart from this
 * (`DeploymentAccounts`), so nothing here ever holds one.
 *
 * What a method changes is keyed by the call and the attempt, and the server may ask again for
 * the same one: it must not change anything twice.
 */
export interface Procurement<Tx = unknown> {
  /** Whether the deployment serves this operation for this team with its own account. */
  offers(given: {
    readonly teamId: string;
    /** The provider the operation belongs to, whose account would serve it. */
    readonly provider: string;
    readonly operation: string;
  }): Promise<boolean>;
  /**
   * Whether calls sent with a team's connection to `provider` are billed to the deployment's own
   * OAuth app (such as X Pay Per Use). When true, every call through a connection to `provider`
   * must be a metered operation offered by procurement and goes through `price` -> `reserve` ->
   * `charge` -> `settle`; unlisted paths and unoffered operations are refused with `not_priced`.
   */
  billsConnection?(given: {
    readonly teamId: string;
    readonly provider: string;
  }): boolean | Promise<boolean>;
  /** What the most a call can use would cost the team, before anything is held. */
  price(given: {
    readonly teamId: string;
    readonly provider: string;
    readonly operation: string;
    readonly bounds: Quantities;
  }): Promise<MicroUsd>;
  /**
   * Holds `amount` of the team's funds for the attempt, or says the team cannot fund it, with
   * where a person adds funds. Asked after the attempt is recorded and before it is sent.
   */
  reserve(given: {
    readonly teamId: string;
    readonly callId: string;
    /** The attempt's place in the call, from zero. */
    readonly attempt: number;
    readonly amount: MicroUsd;
  }): Promise<
    | { readonly kind: "held" }
    | {
        readonly kind: "insufficient";
        readonly url: string;
        readonly expiresAt: number;
      }
  >;
  /**
   * What what a call used costs the team. The server charges it only for an outcome the team pays
   * for, in full, even when it is more than was held. The attempt is named so that what the deployment keeps of
   * what the supplier said it charged is kept for that attempt, once.
   */
  charge(given: {
    readonly teamId: string;
    readonly callId: string;
    /** The attempt's place in the call, from zero. */
    readonly attempt: number;
    readonly provider: string;
    readonly operation: string;
    /** Whether the provider billed the call, and how much of each meter it used. */
    readonly usage: {
      readonly called: boolean;
      readonly meters: Quantities;
    };
    /** What the provider said it charged the deployment's account, when it said. */
    readonly reported?: ProviderCost;
  }): Promise<MicroUsd>;
  /**
   * The attempt is over: `charged` is the team's to pay, from what was held and, when it is more
   * than was held, from the funds beyond it; of what was held, the rest goes back.
   * Not asked for an attempt whose outcome is not known, whose hold stays as it is, nor for one
   * that `reserve` could not hold funds for.
   *
   * Called inside the same database transaction that persists the ended attempt when `options.tx`
   * is provided, so call state and wallet settlement commit or roll back atomically. Post-commit
   * side effects (such as telemetry) register via `options.onCommitted` so they never run on
   * rollback or hold row locks. It is still the deployment's to treat the same attempt twice as
   * once.
   */
  settle(
    given: {
      readonly teamId: string;
      readonly callId: string;
      readonly attempt: number;
      readonly held: MicroUsd;
      readonly charged: MicroUsd;
    },
    options?: {
      readonly tx?: Tx;
      readonly onCommitted?: (fn: () => void | Promise<void>) => void;
    },
  ): Promise<void>;
  /** What the team has left. */
  balance(teamId: string): Promise<MicroUsd>;
  /**
   * Optional check whether the deployment's managed account for `provider` is currently degraded
   * (for example during a cooldown window after HTTP 401/402). Unpinned capability routing skips
   * degraded managed candidates while at least one healthy candidate remains.
   */
  isDegraded?(provider: string): boolean | Promise<boolean>;
  /**
   * Optional notification when a managed (`duang`) attempt observes an account-level supplier
   * refusal (HTTP 401/403 credential refusal or HTTP 402 payment required / out of credits).
   */
  onAccountFailure?(given: {
    readonly provider: string;
    readonly operation: string;
    readonly status: number;
    readonly reason: "credential_refused" | "payment_required";
  }): void;
  /**
   * Optional notification when a managed (`duang`) attempt succeeds (HTTP 2xx), allowing a
   * deployment circuit breaker to clear active degradation for `provider`.
   */
  onAccountSuccess?(given: {
    readonly provider: string;
    readonly operation: string;
  }): void;
}
