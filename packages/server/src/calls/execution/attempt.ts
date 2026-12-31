import { type ProviderCost, providerCostOf } from "@duang-ai/engine/cost";
import {
  DefinitionError,
  type FailureKind,
  type Input,
  type Operation,
  type ProviderResponse,
} from "@duang-ai/engine/definition";
import { type Usage, usageOf } from "@duang-ai/engine/metering";
import {
  isMicroUsd,
  type MicroUsd,
  ZERO_MICRO_USD,
} from "@duang-ai/engine/money";
import type { AuthorizationFailure } from "../../connections/connection";
import { invalidateConnection } from "../../connections/invalidation";
import type { SendResult } from "../../credentials/service";
import type { AttemptOutcome } from "../attempt";
import type { Call } from "../call";
import type { Final, PendingTask } from "../call-snapshot";
import { callError } from "../error";
import { nativeObservation, type WarningRef } from "../native-warnings";
import type { CallResult, ResultContent } from "../result";
import type { ExecutionServices } from "./contract";
import { billedHoldOf, type Sending } from "./sending";

/**
 * The attempt that has been recorded and whose request is going out, or has. Every way it can
 * end goes through here, so the stored call is only ever changed from the version last stored.
 */
export class InFlightAttempt<Tx = unknown> {
  readonly #services: ExecutionServices<Tx>;
  readonly #teamId: string;
  readonly #inFlight: Call;
  /** The call as last stored, which is what the next change is checked against. */
  #stored: Call;
  /** The provider the request goes to, whose connection is repaired if it is refused. */
  readonly provider: string;
  readonly sending: Sending;
  /** What the provider said it charged the team's own account, once its response is read. */
  #providerCharge: ProviderCost | undefined;
  /** What the deployment asked for what was used, for an attempt made with its account. */
  #charge: MicroUsd = ZERO_MICRO_USD;
  /** Whether `procurement.reserve` succeeded for this attempt (true for resumed pending tasks). */
  #reserved: boolean;
  /** Whether a transactional `procurement.settle` hook already rolled back on this attempt. */
  #settlementFailed = false;

  private constructor(
    services: ExecutionServices<Tx>,
    teamId: string,
    inFlight: Call,
    provider: string,
    sending: Sending,
    initial?: {
      readonly charge?: MicroUsd;
      readonly providerCharge?: ProviderCost;
      readonly reserved?: boolean;
    },
  ) {
    this.#services = services;
    this.#teamId = teamId;
    this.#inFlight = inFlight;
    this.#stored = inFlight;
    this.provider = provider;
    this.sending = sending;
    this.#reserved = initial?.reserved ?? false;
    if (initial?.charge !== undefined) this.#charge = initial.charge;
    if (initial?.providerCharge !== undefined)
      this.#providerCharge = initial.providerCharge;
  }

  /**
   * Resumes a `pending` asynchronous attempt loaded from storage so `GET /v1/calls/:callId`
   * can advance and settle it on any stateless instance.
   */
  static resume<Tx>(
    services: ExecutionServices<Tx>,
    pendingCall: Call,
    given: {
      readonly teamId: string;
      readonly provider: string;
      readonly sending: Sending;
      readonly charge?: MicroUsd;
      readonly providerCharge?: ProviderCost;
    },
  ): InFlightAttempt<Tx> {
    return new InFlightAttempt(
      services,
      given.teamId,
      pendingCall,
      given.provider,
      given.sending,
      {
        reserved: billedHoldOf(given.sending) !== undefined,
        ...(given.charge === undefined ? {} : { charge: given.charge }),
        ...(given.providerCharge === undefined
          ? {}
          : { providerCharge: given.providerCharge }),
      },
    );
  }

  /**
   * Recorded before anything is sent: a request that may have gone out must have a record, or
   * a retry could carry it out twice.
   */
  static async begin<Tx>(
    services: ExecutionServices<Tx>,
    started: Call,
    given: {
      readonly teamId: string;
      readonly provider: string;
      readonly warnings?: readonly WarningRef[];
      /** The operation's id; absent for a native request that matched none. */
      readonly operation?: string;
      readonly sending: Sending;
    },
  ): Promise<InFlightAttempt<Tx>> {
    const now = services.now ?? Date.now;
    const { provider, operation, sending } = given;
    const hold = billedHoldOf(sending);
    const inFlight = started.beginAttempt(
      {
        provider,
        ...(operation === undefined ? {} : { operation }),
        credential:
          sending.kind === "connection"
            ? {
                kind: "connection",
                connectionId: sending.connection.id,
                ...(sending.connection.authorization.account === undefined
                  ? {}
                  : {
                      account: sending.connection.authorization.account.label,
                    }),
                ...(hold === undefined ? {} : { billed: true as const }),
              }
            : { kind: sending.kind },
        // Recorded before it is held, so that whatever the deployment holds has an attempt here.
        hold: hold ?? ZERO_MICRO_USD,
      },
      now(),
      given.warnings,
    );
    await services.calls.save(inFlight, started);
    return new InFlightAttempt(
      services,
      given.teamId,
      inFlight,
      provider,
      sending,
    );
  }

  #now(): number {
    return (this.#services.now ?? Date.now)();
  }

  async #persist(
    call: Call,
    options?: {
      readonly inTransaction?: (
        tx: Tx,
        onCommitted: (fn: () => void | Promise<void>) => void,
      ) => Promise<void>;
    },
  ): Promise<void> {
    try {
      await this.#services.calls.save(call, this.#stored, options);
      this.#stored = call;
    } catch (error) {
      if (options?.inTransaction !== undefined) {
        this.#settlementFailed = true;
      }
      throw error;
    }
  }

  /**
   * Keeps what the provider said it charged, for the end of the attempt. Only the team's own
   * account is told of: what another account was charged is not the team's to see.
   */
  told(charge: ProviderCost | undefined): void {
    if (this.sending.kind === "connection" && this.sending.hold === undefined)
      this.#providerCharge = charge;
  }

  /**
   * Asks the deployment what what the attempt used costs, from the original response, for a billed
   * attempt (`duang` account or deployment-billed OAuth app). Usage the definition cannot read is
   * charged nothing: the deployment carries what it cannot tell the team it used.
   */
  async meter(
    operation: Operation,
    input: Input,
    response: ProviderResponse,
    billedAs: Operation = operation,
  ): Promise<void> {
    const { procurement } = this.#services;
    if (billedHoldOf(this.sending) === undefined || procurement === undefined)
      return;
    let usage: Usage;
    let reported: ProviderCost | undefined;
    try {
      usage = usageOf(operation, input, response);
      reported = providerCostOf(operation, input, response);
    } catch (error) {
      if (!(error instanceof DefinitionError)) throw error;
      return;
    }
    if (usage.kind === "unmetered")
      throw new Error("Only a metered operation is sold");
    const amount = await procurement.charge({
      teamId: this.#teamId,
      callId: this.callId,
      attempt: this.index,
      provider: billedAs.provider,
      operation: billedAs.key,
      usage: { called: usage.called, meters: usage.meters },
      ...(reported === undefined ? {} : { reported }),
    });
    if (!isMicroUsd(amount))
      throw new Error("A charge is a whole number of micro-dollars");
    this.#charge = amount;
  }

  /** Whether metering has already priced a positive charge for this attempt. */
  get hasCharge(): boolean {
    return this.#charge > 0;
  }

  /**
   * Notifies deployment procurement of managed (`duang`) supplier account health signals:
   * credential refusals (401/403), payment required (402), or successful 2xx responses.
   * Never invoked for team connections or anonymous routes.
   */
  observeManagedResponse(
    operation: string,
    status: number,
    failureError?: FailureKind,
  ): void {
    const { procurement } = this.#services;
    const isManaged = this.sending.kind === "duang";
    const isBilledConnection =
      this.sending.kind === "connection" && this.sending.hold !== undefined;
    if ((!isManaged && !isBilledConnection) || procurement === undefined)
      return;
    try {
      if (
        isManaged &&
        (failureError === "credential_refused" ||
          failureError === "missing_scopes")
      ) {
        procurement.onAccountFailure?.({
          provider: this.provider,
          operation,
          status,
          reason: "credential_refused",
        });
      } else if (status === 402) {
        procurement.onAccountFailure?.({
          provider: this.provider,
          operation,
          status,
          reason: "payment_required",
        });
      } else if (failureError === undefined && status >= 200 && status < 300) {
        procurement.onAccountSuccess?.({
          provider: this.provider,
          operation,
        });
      }
    } catch (error) {
      this.#services.failed("procurement_observer_failed", error);
    }
  }

  get paginationUnavailable(): boolean {
    const target = this.#inFlight.target;
    return (
      target.kind === "request" &&
      target.warnings?.some(
        (w) => w.code === "automatic_pagination_unavailable",
      ) === true
    );
  }

  /** Only the original matched BYOK submission, never polls, retries or dry runs. */
  observeNativeSubmit(sent: SendResult | undefined): void {
    const target = this.#inFlight.target;
    if (
      target.kind !== "request" ||
      target.operation === undefined ||
      this.sending.kind !== "connection" ||
      this.sending.hold !== undefined
    )
      return;
    try {
      this.#services.observeNativeSchema?.(
        nativeObservation(target.warnings, sent),
      );
    } catch {
      // Telemetry must never turn a completed write into a retry.
      return;
    }
  }

  /** Where the attempt is in the call, from zero. */
  get index(): number {
    return this.#inFlight.attempts.length - 1;
  }

  get callId(): string {
    return this.#inFlight.id;
  }

  /** The call with the attempt ended; nothing is stored until it is settled or repaired. */
  end(outcome: AttemptOutcome): Call {
    const told = this.#providerCharge;
    const billed = billedHoldOf(this.sending) !== undefined;
    return this.#inFlight.endAttempt(
      {
        outcome,
        ...(billed ? { charge: this.#charge } : {}),
        ...(told === undefined ? {} : { providerCharge: told }),
      },
      this.#now(),
    );
  }

  /**
   * Returns a transactional hook that settles the attempt's hold in the same database transaction
   * as persisting the ended attempt.
   */
  #settlementHook(
    call: Call,
  ):
    | ((
        tx: Tx,
        onCommitted: (fn: () => void | Promise<void>) => void,
      ) => Promise<void>)
    | undefined {
    const { procurement } = this.#services;
    const held = billedHoldOf(this.sending);
    if (held === undefined || procurement === undefined) return undefined;
    const settlement = call.attempts[this.index]?.settlement;
    if (settlement?.kind !== "settled") return undefined;
    const given = {
      teamId: this.#teamId,
      callId: call.id,
      attempt: this.index,
      held,
      charged: settlement.teamCharge,
    };
    return (tx, onCommitted) => procurement.settle(given, { tx, onCommitted });
  }

  async #balance(): Promise<MicroUsd | undefined> {
    const { procurement } = this.#services;
    if (billedHoldOf(this.sending) === undefined || procurement === undefined)
      return undefined;
    try {
      return await procurement.balance(this.#teamId);
    } catch (error) {
      this.#services.failed("balance_failed", error);
      return undefined;
    }
  }

  async settle(
    ended: Call,
    final: Final,
    content?: ResultContent,
  ): Promise<CallResult> {
    const at = this.#now();
    const done = ended.finish(final, at);
    const inTransaction = this.#settlementHook(done);
    await this.#persist(
      done,
      inTransaction === undefined ? undefined : { inTransaction },
    );
    const balance = await this.#balance();
    const shown = balance === undefined ? {} : { balance };
    if (content === undefined) return done.result(at, shown);
    await this.#services.results.put(done.teamId, done.id, content);
    return done.result(at, { content, ...shown });
  }

  /**
   * Holds the team's funds for an attempt made with the deployment's account, which is recorded
   * already: whatever is held has an attempt to settle it against. Says where a person adds funds
   * when the team cannot fund it.
   */
  async reserve(): Promise<
    { readonly url: string; readonly expiresAt: number } | undefined
  > {
    const { procurement } = this.#services;
    const hold = billedHoldOf(this.sending);
    if (procurement === undefined || hold === undefined)
      throw new Error("Only a billed attempt holds funds");
    const reserved = await procurement.reserve({
      teamId: this.#teamId,
      callId: this.callId,
      attempt: this.index,
      amount: hold,
    });
    if (reserved.kind === "held") {
      this.#reserved = true;
      return undefined;
    }
    return { url: reserved.url, expiresAt: reserved.expiresAt };
  }

  /**
   * The deployment could not hold the funds the attempt needs, so nothing was sent: the call ends
   * asking a person to add funds, and the team is charged nothing for it.
   */
  async unfunded(action: {
    readonly url: string;
    readonly expiresAt: number;
  }): Promise<CallResult> {
    const ended = this.end({
      kind: "failed",
      cause: "duang",
      disclosed: false,
      error: callError("internal_error"),
    });
    const at = this.#now();
    const done = ended.finish(
      { kind: "needs_user_action", action: { kind: "top_up", ...action } },
      at,
    );
    // Nothing was held, so there is nothing to settle.
    await this.#persist(done);
    return done.result(at);
  }

  /** Records an accepted asynchronous task and transitions the call to `pending`. */
  async accept(
    taskId: string,
    pollAfter: number,
    pendingTask?: Omit<PendingTask, "charge" | "providerCharge">,
  ): Promise<void> {
    const at = this.#now();
    const taskState: PendingTask | undefined =
      pendingTask === undefined
        ? undefined
        : {
            ...pendingTask,
            ...(this.#charge > 0 ? { charge: this.#charge } : {}),
            ...(this.#providerCharge === undefined
              ? {}
              : { providerCharge: this.#providerCharge }),
          };
    const accepted = this.#inFlight.endAttempt(
      {
        outcome: {
          kind: "accepted",
          taskId,
          pollAfter: Math.max(at, pollAfter),
        },
        ...(taskState === undefined ? {} : { pendingTask: taskState }),
      },
      at,
    );
    await this.#persist(accepted);
  }

  /** Current `pending` view of the stored call, returned when inline waiting yields to polling. */
  pendingResult(): CallResult {
    return this.#stored.result(this.#now());
  }

  /** Advances `pollAfter` on a pending asynchronous task. */
  async pollAgain(pollAfter: number): Promise<void> {
    const at = this.#now();
    const status = this.#stored.status;
    if (status.kind !== "pending" || at >= status.deadline) return;
    const clamped = Math.max(at, Math.min(pollAfter, status.deadline));
    await this.#persist(this.#stored.pollAgain(clamped, at));
  }

  /** Finishes a pending asynchronous task attempt and settles its hold inside the transaction. */
  async finishTask(
    outcome: Extract<
      AttemptOutcome,
      { kind: "succeeded" | "no_result" | "failed" | "received" | "expired" }
    >,
    content?: ResultContent,
  ): Promise<CallResult> {
    const at = this.#now();
    const told = this.#providerCharge;
    const done = this.#stored.endTask(
      {
        outcome,
        ...(outcome.kind !== "expired" &&
        billedHoldOf(this.sending) !== undefined
          ? { charge: this.#charge }
          : {}),
        ...(outcome.kind !== "expired" && told !== undefined
          ? { providerCharge: told }
          : {}),
      },
      at,
    );
    const inTransaction = this.#settlementHook(done);
    await this.#persist(
      done,
      inTransaction === undefined ? undefined : { inTransaction },
    );
    const balance = await this.#balance();
    const shown = balance === undefined ? {} : { balance };
    if (content === undefined) return done.result(at, shown);
    await this.#services.results.put(done.teamId, done.id, content);
    return done.result(at, { content, ...shown });
  }

  /**
   * Closes a pending asynchronous task attempt (settling its hold inside the transaction) and
   * returns the call to `running` so capability execution can try the next candidate.
   */
  async closeTask(
    outcome: Extract<
      AttemptOutcome,
      { kind: "no_result" | "failed" | "expired" }
    >,
  ): Promise<Call> {
    const at = this.#now();
    const told = this.#providerCharge;
    const closed = this.#stored.closeTask(
      {
        outcome,
        ...(outcome.kind !== "expired" &&
        billedHoldOf(this.sending) !== undefined
          ? { charge: this.#charge }
          : {}),
        ...(outcome.kind !== "expired" && told !== undefined
          ? { providerCharge: told }
          : {}),
      },
      at,
    );
    const inTransaction = this.#settlementHook(closed);
    await this.#persist(
      closed,
      inTransaction === undefined ? undefined : { inTransaction },
    );
    return closed;
  }

  /** Closes a pending asynchronous task as failed, invalidates the team connection, and asks a person to reconnect. */
  async repairTask(
    outcome: Extract<AttemptOutcome, { kind: "failed" }>,
    reason: AuthorizationFailure,
  ): Promise<CallResult> {
    const closed = await this.closeTask(outcome);
    const { provider, sending } = this;
    if (sending.kind !== "connection")
      throw new Error(
        "An attempt without a credential has no connection to repair",
      );
    const { connection } = sending;
    await invalidateConnection(
      this.#services.connections,
      this.#teamId,
      provider,
      connection.id,
      reason,
      () => this.#now(),
    );
    const link = await this.#services.connectAccount(provider, connection.id);
    return this.settle(closed, {
      kind: "needs_user_action",
      action: {
        kind: "connect_account",
        provider,
        connection: connection.id,
        reason,
        ...link,
      },
    });
  }

  /** Whether the stored snapshot already records a terminal end for this attempt. */
  get concluded(): boolean {
    const end = this.#stored.attempts[this.index]?.end;
    return end !== undefined && end.outcome.kind !== "accepted";
  }

  /**
   * Ends an unconcluded attempt as `unknown` and finishes the call as `outcome_unknown` when
   * execution fails or is interrupted before settlement, releasing any reserved hold at zero
   * charge in the same transaction (falling back to `unresolved` only if settlement itself fails).
   */
  async abandon(): Promise<void> {
    if (!this.#stored.running && this.#stored.status.kind !== "pending") return;
    const at = this.#now();
    if (this.#settlementFailed) {
      await this.#persist(this.#stored.abandon(at, { unsettled: true }));
      return;
    }
    const abandoned = this.#stored.abandon(at);
    const inTransaction = this.#reserved
      ? this.#settlementHook(abandoned)
      : undefined;
    if (inTransaction === undefined) {
      await this.#persist(abandoned);
      return;
    }
    try {
      await this.#persist(abandoned, { inTransaction });
    } catch (error) {
      this.#services.failed("abandon_settle_failed", error);
      // Do not mark the hold settled when the wallet transaction failed; persist `unresolved` so
      // `settleOrphanedCalls` can release it once the database/wallet recovers.
      await this.#persist(this.#stored.abandon(at, { unsettled: true }));
    }
  }

  /**
   * Stores the call with the attempt ended and the call still being carried out, for a call that
   * goes on to another attempt. What is returned is what that attempt starts from.
   */
  async close(ended: Call): Promise<Call> {
    const inTransaction = this.#settlementHook(ended);
    await this.#persist(
      ended,
      inTransaction === undefined ? undefined : { inTransaction },
    );
    return ended;
  }

  /**
   * After the attempt is recorded as ended and before the call is finished, so that a failure in
   * between leaves an ended attempt and not one that looks as if it were still in the air.
   */
  async repair(ended: Call, reason: AuthorizationFailure): Promise<CallResult> {
    const { provider, sending } = this;
    // Nothing was sent that a person could mend, so a call without a credential never gets here.
    if (sending.kind !== "connection")
      throw new Error(
        "An attempt without a credential has no connection to repair",
      );
    const { connection } = sending;
    await this.#persist(ended);
    await invalidateConnection(
      this.#services.connections,
      this.#teamId,
      provider,
      connection.id,
      reason,
      () => this.#now(),
    );
    const link = await this.#services.connectAccount(provider, connection.id);
    return this.settle(ended, {
      kind: "needs_user_action",
      action: {
        kind: "connect_account",
        provider,
        connection: connection.id,
        reason,
        ...link,
      },
    });
  }
}
