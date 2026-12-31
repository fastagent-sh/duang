import type { Catalog } from "@duang-ai/engine/definition";
import type { ProviderSet } from "@duang-ai/engine/match";
import type { MicroUsd } from "@duang-ai/engine/money";
import type { ConnectionStore } from "../../connections/store";
import type { CredentialService } from "../../credentials/service";
import type { CapabilityOrder } from "../../lib/capability-order";
import type { CallStore } from "../call-store";
import type { nativeObservation } from "../native-warnings";
import type { Procurement } from "../procurement";
import type { ResultStore } from "../result-store";

/** What every call says besides what it calls. */
export interface CallRequest {
  readonly teamId: string;
  /** The team key the call was made with. */
  readonly keyId: string;
  readonly maxCost: MicroUsd;
  readonly metadata?: Readonly<Record<string, string>>;
  readonly idempotencyKey?: string;
  /** Maximum inline wait (ms) for an asynchronous task before returning `pending`. */
  readonly waitMs?: number;
  /** Everything the caller sent except the idempotency key, for telling a repeat from a different request. */
  readonly sent: unknown;
}

/** A request to a provider's API, as the caller wrote it. */
export interface NativeCallRequest extends CallRequest {
  readonly account?: string;
  /**
   * With the wire's field names. Its method and address were checked when the body was read, so
   * the call can be recorded under them; everything else is checked against the provider.
   */
  readonly request: {
    readonly method: string;
    readonly url: string;
    readonly query?: unknown;
    readonly headers?: unknown;
    readonly body?: unknown;
    readonly body_base64?: unknown;
  };
}

export interface ExecutionServices<Tx = unknown> {
  readonly calls: CallStore<Tx>;
  readonly observeNativeSchema?: (
    event: ReturnType<typeof nativeObservation>,
  ) => void;
  /** Where what the provider returned is kept for the caller to read again. */
  readonly results: ResultStore;
  readonly connections: ConnectionStore;
  readonly catalog: Catalog;
  /** The order a capability asks the providers that serve it; the catalog's when it is not given. */
  readonly capabilityOrder?: CapabilityOrder;
  /** The catalog's providers and the team's own, which a native request's address is matched against. */
  nativeProviders(teamId: string): Promise<ProviderSet>;
  /** Signs the cursors of the lists of calls this deployment gives out, and opens only those. */
  readonly cursorKey: CryptoKey;
  /** Only sending: nothing here can read a secret. */
  readonly credentials: Pick<
    CredentialService,
    "send" | "sendAnonymous" | "sendWithDeploymentAccount"
  >;
  /**
   * How the deployment serves an operation with its own account and charges for it; absent where
   * it does not, and then only the team's connections and free routes serve a call.
   */
  readonly procurement?: Omit<Procurement<Tx>, "secret">;
  /** A link a member follows to add a connection, or to repair the named one. */
  connectAccount(
    provider: string,
    connection?: string,
  ): Promise<{ readonly url: string; readonly expiresAt: number }>;
  readonly now?: () => number;
  /**
   * Maximum time in milliseconds a capability call waits for one asynchronous provider task to
   * finish before expiring it and falling back to the next provider (default 120_000 ms).
   */
  readonly asyncTaskTimeoutMs?: number;
  /**
   * Where a failure that does not stop a call is told to an operator. `event` names what failed;
   * `error` is never shown, only what it is called.
   */
  failed(
    event:
      | "balance_failed"
      | "procurement_observer_failed"
      | "abandon_settle_failed",
    error: unknown,
  ): void;
}
