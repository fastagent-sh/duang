import type { CallId } from "@duang-ai/engine/ids";
import { Schema } from "effect";
import type { Call } from "./call";

/** The stored revision is no longer the one the change was made from. */
export class CallConflict extends Schema.TaggedError<
  CallConflict,
  { readonly brand: unique symbol }
>()("CallConflict", {}) {
  override get message(): string {
    return "The call changed since it was loaded";
  }
}

/** Optional filters for `GET /v1/calls`. */
export interface CallListFilter {
  readonly state?:
    | "succeeded"
    | "no_result"
    | "pending"
    | "needs_user_action"
    | "failed";
  readonly capability?: string;
  readonly provider?: string;
}

/** Where a call stands in a team's history. */
export interface CallPosition {
  readonly receivedAt: number;
  readonly id: CallId;
}

export type Created =
  | { readonly kind: "created" }
  /** The team's call that already holds this idempotency key. */
  | { readonly kind: "existing"; readonly call: Call };

export interface CallStore<Tx = unknown> {
  /**
   * Stores a newly received call. When it carries an idempotency key that the team's call still
   * holds, nothing is stored and that call is returned, however many requests arrive at once. A
   * key whose window has passed is released first, so it can be used again.
   */
  create(call: Call): Promise<Created>;
  /**
   * The team's calls, newest first: at most `limit`, starting after `after` when it is given. Calls
   * received at the same time follow each other in a fixed order, so no call is skipped or shown
   * twice between pages.
   */
  list(
    teamId: string,
    page: {
      readonly limit: number;
      readonly after?: CallPosition;
      readonly filter?: CallListFilter;
    },
  ): Promise<Call[]>;
  /** Another team's call is the same as none. */
  load(teamId: string, id: CallId): Promise<Call | undefined>;
  /**
   * Stores the call as it is now, only if the stored revision is that of `previous`, the call as
   * it was last loaded or stored, and throws `CallConflict` otherwise. A change that is not stored
   * has not happened, so the caller must store an attempt before it sends anything.
   * `inTransaction` runs inside the same database transaction so settlement commits or rolls back
   * atomically with the call state; callbacks passed to `onCommitted` run strictly after commit.
   */
  save(
    call: Call,
    previous: Call,
    options?: {
      readonly inTransaction?: (
        tx: Tx,
        onCommitted: (fn: () => void | Promise<void>) => void,
      ) => Promise<void>;
    },
  ): Promise<void>;
}
