import { Schema } from "effect";
import type { ConnectionChange, ConnectionSet } from "./connection";

/** The stored revision is no longer the one the change was made from. Reload and decide again. */
export class ConnectionConflict extends Schema.TaggedError<
  ConnectionConflict,
  { readonly brand: unique symbol }
>()("ConnectionConflict", {}) {
  override get message(): string {
    return "The connections changed since they were loaded";
  }
}

export interface ConnectionStore {
  /** Empty, at revision 0, when the team has no connection to the provider. */
  load(teamId: string, provider: string): Promise<ConnectionSet>;
  /** Every provider the team has connected, deleted connections included. */
  list(teamId: string): Promise<readonly ConnectionSet[]>;
  /** Another team's connection is the same as none. */
  providerOf(teamId: string, connectionId: string): Promise<string | undefined>;
  /**
   * Stores the change and its event together, only if the stored revision is the one before
   * `change.event.revision`, and throws `ConnectionConflict` otherwise. It never touches secrets:
   * they may live in a service that no transaction here can reach.
   */
  save(change: ConnectionChange): Promise<void>;
}

/**
 * Removes the secret a deleted connection named. It is called only after the deletion is stored,
 * so a failure leaves unreferenced ciphertext, never a live connection without its secret. An
 * implementation does not reject: it reports the failure itself, because the caller's deletion
 * has already succeeded and cannot be taken back.
 */
export interface SecretDisposal {
  remove(teamId: string, secretRef: string): Promise<void>;
}
