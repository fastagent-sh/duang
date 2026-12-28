import {
  checkCapabilityInput,
  operationInputOf,
} from "@duang-ai/engine/capability";
import {
  type Capability,
  Declined,
  type Input,
  type InputData,
  type Json,
  type Operation,
} from "@duang-ai/engine/definition";
import type { InputFieldError } from "@duang-ai/engine/input";
import { boundsOf, type Quantities } from "@duang-ai/engine/metering";
import { isMicroUsd, type MicroUsd } from "@duang-ai/engine/money";
import { type PreparedRequest, prepareRequest } from "@duang-ai/engine/request";
import { Clock, Effect } from "effect";
import type { Connection } from "../../connections/connection";
import { chooseCredential } from "../../connections/credential-choice";
import { selectConnection } from "../../connections/selection";
import { DEFAULT_TIMEOUT_MS, type SendResult } from "../../credentials/service";
import { inCapabilityOrder } from "../../lib/capability-order";
import { closestIds } from "../../lib/closest";
import type { Call } from "../call";
import type { Final } from "../call-snapshot";
import { readCursor } from "../cursor";
import {
  type CallError,
  type ConnectReason,
  callError,
  type ErrorCode,
} from "../error";
import type { CallResult } from "../result";
import { type AttemptStep, runAsyncAttemptEffect } from "./async-task";
import type { CallRequest, ExecutionServices } from "./contract";
import { runAttemptEffect } from "./lifecycle";
import { judgeAttempt } from "./outcome";
import {
  costLimitExceeded,
  isAnonymousOperation,
  isBilledConnection,
} from "./prepare";
import { concludeCall, receiveCall } from "./receive";
import { billedHoldOf, type Sending, send } from "./sending";

/**
 * Total synchronous wall-clock budget for a single `POST /v1/calls` capability execution, kept
 * strictly below MCP's 60s default client timeout (`DEFAULT_REQUEST_TIMEOUT_MSEC`) and Fly's
 * 60s rolling-deploy drain window. Decoupled from `EXECUTION_MS` (crash-detection lease).
 */
export const SYNC_BUDGET_MS = 55_000;
/**
 * Per-attempt timeout when fallback candidates remain, so a hung first provider fails fast and
 * leaves room for subsequent candidates inside `SYNC_BUDGET_MS`.
 */
export const FALLBACK_ATTEMPT_TIMEOUT_MS = 25_000;
/** Submit timeout for pure asynchronous operations that return a task id immediately. */
export const ASYNC_SUBMIT_TIMEOUT_MS = 15_000;
/** Margin reserved inside `SYNC_BUDGET_MS` for settling and recording the call. */
const END_MARGIN_MS = 2_000;
/**
 * Less time than this is too little to ask another provider: a request is cut off before the
 * provider answers, and then whether it did its work is not known. A provider may take ten seconds
 * of its own accord, as Hunter does unless it is told to look for less.
 */
const MIN_ATTEMPT_MS = 10_000;

export interface CapabilityRequest extends CallRequest {
  /** The capability's name. */
  readonly capability: string;
  /** What it is asked with, as the caller gave it. */
  readonly input: unknown;
  /** The next page of an answer, asked of the operation that gave the page before. */
  readonly cursor?: string;
  readonly routing?: {
    /** Exactly these providers, in this order. */
    readonly providers?: readonly string[];
    /** Whether to go on to the next provider when one has nothing or fails. */
    readonly fallback?: boolean;
    /** Filters the caller allows to be left out; a capability with none can name none. */
    readonly allowIgnoredFilters?: readonly string[];
  };
  /** Keep the provider's own answer beside the capability's output. */
  readonly includeData: boolean;
}

/** One provider that serves the capability, and what it takes to ask it. */
type Candidate =
  | {
      readonly kind: "ready";
      readonly operation: Operation;
      readonly request: PreparedRequest;
      readonly sending: Sending;
      /** The operation's input, which its rules read. */
      readonly input: Input;
    }
  /**
   * Served with the deployment's own account, for a team with no connection to the provider:
   * priced and held when it is its turn, with what the input lets it use at most.
   */
  | {
      readonly kind: "procured";
      readonly operation: Operation;
      readonly request: PreparedRequest;
      readonly bounds: Quantities;
      readonly input: Input;
      readonly connection?: Connection;
    }
  /** The team's connection to it is there but cannot be used until it is made again. */
  | {
      readonly kind: "broken";
      readonly operation: Operation;
      readonly connection: string;
      readonly reason: ConnectReason;
    };

type Plan =
  | {
      readonly kind: "ready";
      readonly capability: Capability;
      readonly input: Readonly<Record<string, Json>>;
      readonly candidates: readonly Candidate[];
    }
  | { readonly kind: "concluded"; readonly final: Final };

const failed = (error: CallError): Plan => ({
  kind: "concluded",
  final: { kind: "failed", error },
});

/**
 * Executes a capability call: the providers the team can ask are tried in turn, each attempt recorded
 * before it is sent, until one has the answer. Whoever the call ends with is the one it says
 * served it.
 */
export function executeCapabilityCallEffect<Tx>(
  services: ExecutionServices<Tx>,
  request: CapabilityRequest,
): Effect.Effect<CallResult, unknown> {
  return Effect.gen(function* () {
    let clockNow = yield* Clock.currentTimeMillis;
    const syncNow: Effect.Effect<number> =
      services.now !== undefined
        ? Effect.sync(() => services.now?.() ?? Date.now())
        : Clock.currentTimeMillis.pipe(
            Effect.tap((at) =>
              Effect.sync(() => {
                clockNow = at;
              }),
            ),
          );
    yield* syncNow;
    const timedServices: ExecutionServices<Tx> =
      services.now !== undefined
        ? services
        : { ...services, now: () => clockNow };

    const receipt = yield* Effect.tryPromise(() =>
      receiveCall(timedServices, {
        ...request,
        target: { kind: "capability", capability: request.capability },
      }),
    );
    if (receipt.kind === "answered") return receipt.result;
    const plan = yield* Effect.tryPromise(() =>
      planCapability(timedServices, request),
    );
    if (plan.kind === "concluded")
      return yield* Effect.tryPromise(() =>
        concludeCall(timedServices, receipt.call, plan.final),
      );
    return yield* carryOutEffect(
      timedServices,
      receipt.call,
      request,
      plan,
      syncNow,
    );
  });
}

export async function executeCapabilityCall<Tx>(
  services: ExecutionServices<Tx>,
  request: CapabilityRequest,
): Promise<CallResult> {
  return Effect.runPromise(executeCapabilityCallEffect(services, request));
}

/**
 * Everything decided before anything is recorded of an attempt: that the capability is there and the
 * input is its own, which providers serve it for this team, and in what order.
 */
async function planCapability<Tx>(
  services: ExecutionServices<Tx>,
  request: CapabilityRequest,
): Promise<Plan> {
  const { catalog } = services;
  const capability = catalog.capability(request.capability);
  const served =
    capability === undefined
      ? []
      : inCapabilityOrder(
          services.capabilityOrder,
          capability.name,
          catalog.serving(capability.name),
        );
  if (capability === undefined || served.length === 0) {
    const near = closestIds(
      request.capability,
      catalog.capabilities
        .filter((one) => catalog.serving(one.name).length > 0)
        .map((one) => one.name),
    );
    return failed(
      callError(
        "unknown_operation",
        near.length === 0 ? {} : { didYouMean: near },
      ),
    );
  }

  const checked = checkCapabilityInput(capability, request.input);
  if (checked.kind === "invalid_input")
    return failed(
      callError("invalid_input", {
        fields: checked.fields.map((field) => ({
          ...field,
          at: `/input${field.at}`,
        })),
      }),
    );

  const refused = (
    at: string,
    problem: string,
    allowedValues?: readonly string[],
  ) =>
    failed(
      callError("invalid_input", {
        fields: [
          {
            at,
            problem,
            ...(allowedValues === undefined ? {} : { allowedValues }),
          },
        ],
      }),
    );
  if ((request.routing?.allowIgnoredFilters ?? []).length > 0)
    return refused(
      "/routing/allow_ignored_filters",
      "names a filter this capability does not have",
    );
  let order = served;
  // A page after the first is the operation's that gave the one before, and no other's.
  let resume:
    | { readonly operation: Operation; readonly set: InputData }
    | undefined;
  if (request.cursor !== undefined) {
    const read = await readCursor(request.cursor, {
      capability: capability.name,
      input: checked.input,
    });
    if (read.kind === "invalid") return refused("/cursor", read.problem);
    const operation = served.find(
      (one) => one.key === read.operation && one.pagination !== undefined,
    );
    if (operation === undefined)
      return refused(
        "/cursor",
        "is not the cursor of a provider that serves this capability and pages",
      );
    resume = { operation, set: read.set };
    order = [operation];
  }
  const named = resume === undefined ? request.routing?.providers : undefined;
  if (named !== undefined) {
    const serving = new Set<string>(
      served.map((operation) => operation.provider),
    );
    const unserving = named.findIndex((name) => !serving.has(name));
    if (unserving >= 0)
      return refused(
        `/routing/providers/${unserving}`,
        "is not a provider that serves this capability",
        [...serving],
      );
    // Exactly the order given, never reranked.
    order = named.flatMap((name) =>
      served.filter((operation) => operation.provider === name),
    );
  }

  const now = services.now ?? Date.now;
  const candidates: Candidate[] = [];
  let lacking: Operation | undefined;
  let unaccepted = false;
  /** What each provider that does not answer the question says, for a caller that no provider answers. */
  const declined: InputFieldError[] = [];
  for (const operation of order) {
    const first = operationInputOf(operation, checked.input);
    const given =
      first instanceof Declined || resume === undefined
        ? first
        : { ...first, ...resume.set };
    if (given instanceof Declined) {
      declined.push({
        at:
          given.field === undefined
            ? "/input"
            : `/input/${given.field.replaceAll("~", "~0").replaceAll("/", "~1")}`,
        problem: `${operation.provider} ${given.problem}`,
      });
      continue;
    }
    const prepared = prepareRequest(catalog, operation.key, given);
    if (prepared.kind !== "prepared") {
      // The provider would not take what the capability was asked with: it is passed over.
      unaccepted = true;
      continue;
    }
    const connections = await services.connections.load(
      request.teamId,
      operation.provider,
    );
    const selected = selectConnection(connections, {
      teamId: request.teamId,
      provider: operation.provider,
      now: now(),
    });
    const anonymous = isAnonymousOperation(services, operation);
    const metered = operation.usage !== undefined;
    const billedConnection = await isBilledConnection(
      services,
      request.teamId,
      operation.provider,
    );
    // The deployment is asked only for a provider nothing of the team's can serve.
    const offered =
      metered &&
      !billedConnection &&
      selected.kind === "none" &&
      !anonymous &&
      services.procurement !== undefined &&
      (await services.procurement.offers({
        teamId: request.teamId,
        provider: operation.provider,
        operation: operation.key,
      }));
    const choice = chooseCredential(selected, {
      provider: operation.provider,
      anonymous,
      priced: metered,
      duang: offered,
    });
    switch (choice.kind) {
      case "connection":
        if (billedConnection) {
          if (
            !metered ||
            services.procurement === undefined ||
            !(await services.procurement.offers({
              teamId: request.teamId,
              provider: operation.provider,
              operation: operation.key,
            }))
          ) {
            break;
          }
          const bounds = boundsOf(operation, prepared.input);
          if (bounds.kind !== "bounded") break;
          candidates.push({
            kind: "procured",
            operation,
            request: prepared.request,
            input: prepared.input,
            bounds: bounds.meters,
            connection: choice.connection,
          });
          break;
        }
        candidates.push({
          kind: "ready",
          operation,
          request: prepared.request,
          sending: { kind: "connection", connection: choice.connection },
          input: prepared.input,
        });
        break;
      case "anonymous":
        candidates.push({
          kind: "ready",
          operation,
          request: prepared.request,
          sending: { kind: "anonymous" },
          input: prepared.input,
        });
        break;
      case "needs_user_action":
        // A connection that is not there, or was deleted, is a provider the team cannot ask. One
        // that is there and cannot be used stops the call, so that it is mended.
        if (
          choice.reason === "no_connection" ||
          choice.reason === "deleted" ||
          choice.userAction.connection === undefined
        )
          lacking ??= operation;
        else
          candidates.push({
            kind: "broken",
            operation,
            connection: choice.userAction.connection,
            reason: choice.reason,
          });
        break;
      case "invalid_input":
        return refused(
          "/account",
          "is not an account of this team for this provider",
        );
      case "ambiguous":
        return failed(
          callError("invalid_input", {
            fields: [
              {
                at: "/routing",
                problem: `provider ${operation.provider} has multiple connected accounts and no default; list them via GET /v1/accounts?provider=${operation.provider} or set a default account in the console`,
              },
            ],
            alternatives: choice.accounts,
          }),
        );
      case "duang": {
        const bounds = boundsOf(operation, prepared.input);
        // What the capability was asked with does not bound what this provider could use, so it
        // cannot be paid for from the team's funds: it is passed over.
        if (bounds.kind !== "bounded") {
          unaccepted = true;
          break;
        }
        candidates.push({
          kind: "procured",
          operation,
          request: prepared.request,
          bounds: bounds.meters,
          input: prepared.input,
        });
        break;
      }
    }
  }
  // Unless the caller fixed the order, team accounts come before deployment accounts, and within
  // each tier fast synchronous operations come before asynchronous ones.
  let planned: readonly Candidate[] = candidates;
  if (named === undefined) {
    candidates.sort(
      (a, b) =>
        Number(a.kind === "procured") - Number(b.kind === "procured") ||
        Number(a.operation.async !== undefined) -
          Number(b.operation.async !== undefined),
    );
    const isDegraded = services.procurement?.isDegraded;
    if (isDegraded !== undefined && candidates.length > 1) {
      const checkedDegraded = await Promise.all(
        candidates.map(async (candidate) => {
          if (candidate.kind !== "procured") {
            return { candidate, degraded: false };
          }
          try {
            return {
              candidate,
              degraded: await isDegraded(candidate.operation.provider),
            };
          } catch (error) {
            services.failed("procurement_observer_failed", error);
            return { candidate, degraded: false };
          }
        }),
      );
      const healthy = checkedDegraded.filter((entry) => !entry.degraded);
      // Skip degraded managed providers only while at least one healthy candidate remains, so
      // sole-provider capabilities keep probing and never falsely prompt `connect_account`.
      if (healthy.length > 0 && healthy.length < candidates.length) {
        planned = healthy.map((entry) => entry.candidate);
      }
    }
  }
  if (planned.length === 0) {
    if (lacking !== undefined)
      return {
        kind: "concluded",
        final: {
          kind: "needs_user_action",
          action: {
            kind: "connect_account",
            provider: lacking.provider,
            ...(await services.connectAccount(lacking.provider)),
          },
        },
      };
    if (unaccepted || declined.length > 0)
      return failed(
        callError("invalid_input", {
          fields: [
            {
              at: "/input",
              problem:
                "is not taken by any provider that serves this capability",
            },
            ...declined,
          ],
        }),
      );
  }
  return {
    kind: "ready",
    capability,
    input: checked.input,
    candidates: planned,
  };
}

/** After a provider fails in these ways, the next one is asked. */
const GOES_ON: readonly ErrorCode[] = [
  "provider_unavailable",
  "rate_limited",
  "provider_rejected",
];

function carryOutEffect<Tx>(
  services: ExecutionServices<Tx>,
  started: Call,
  request: CapabilityRequest,
  plan: Extract<Plan, { kind: "ready" }>,
  syncNow: Effect.Effect<number>,
): Effect.Effect<CallResult, unknown> {
  return Effect.gen(function* () {
    let call = started;
    const fallback = request.routing?.fallback ?? true;
    /** How the attempt before this one ended, once there is one. */
    let last: Final | undefined;
    /** Whether an earlier candidate ran asynchronously (decoupling fallback from `SYNC_BUDGET_MS`). */
    let hadAsync = false;
    /** The least a provider passed over for costing more than the call may would have held. */
    let cheapest: MicroUsd | undefined;
    const timeLeft = (now: number) =>
      call.receivedAt + SYNC_BUDGET_MS - END_MARGIN_MS - now;
    for (const [index, candidate] of plan.candidates.entries()) {
      const now = yield* syncNow;
      const { operation } = candidate;
      // Not the first, which has all the time there is, nor a broken connection, which is reported
      // and not asked. A provider left unasked is not one that has nothing.
      if (
        last !== undefined &&
        !hadAsync &&
        candidate.kind !== "broken" &&
        operation.async === undefined &&
        timeLeft(now) < MIN_ATTEMPT_MS
      )
        return yield* Effect.tryPromise(() =>
          concludeCall(services, call, endOf(last as Final, call, true)),
        );
      if (candidate.kind === "broken") {
        // An earlier unresolved `unknown` or `expired` attempt cannot transition into
        // `needs_user_action` (`checkStatus` forbids it, and it would mask the unresolved hold).
        const prior = last;
        if (
          prior?.kind === "failed" &&
          (prior.error.code === "outcome_unknown" ||
            prior.error.code === "call_expired")
        )
          return yield* Effect.tryPromise(() =>
            concludeCall(services, call, endOf(prior, call)),
          );
        // Never moved on from: the team's own connection has to be mended.
        const link = yield* Effect.tryPromise(() =>
          services.connectAccount(operation.provider, candidate.connection),
        );
        return yield* Effect.tryPromise(() =>
          concludeCall(services, call, {
            kind: "needs_user_action",
            action: {
              kind: "connect_account",
              provider: operation.provider,
              connection: candidate.connection,
              reason: candidate.reason,
              ...link,
            },
          }),
        );
      }

      let sending: Sending;
      if (candidate.kind === "procured") {
        const amount = yield* Effect.tryPromise(() =>
          priceOf(services, request, candidate),
        );
        // What it could cost would take the call past what the caller lets it cost, counting
        // what earlier attempts were charged and what is still held for them.
        if (amount > request.maxCost - call.charged - call.reserved) {
          if (cheapest === undefined || amount < cheapest) cheapest = amount;
          if (index < plan.candidates.length - 1) continue;
          return yield* Effect.tryPromise(() =>
            concludeCall(
              services,
              call,
              last === undefined
                ? {
                    kind: "failed",
                    error: costLimitExceeded(
                      cheapest as MicroUsd,
                      "the least a provider that serves it holds before it is sent",
                    ),
                  }
                : endOf(last, call),
            ),
          );
        }
        sending =
          candidate.connection === undefined
            ? { kind: "duang", hold: amount }
            : {
                kind: "connection",
                connection: candidate.connection,
                hold: amount,
              };
      } else sending = candidate.sending;

      const canFallback = fallback && index < plan.candidates.length - 1;
      const served = {
        capability: plan.capability,
        input: plan.input,
        includeData: request.includeData,
      };
      const syncAttemptCapMs = canFallback
        ? FALLBACK_ATTEMPT_TIMEOUT_MS
        : DEFAULT_TIMEOUT_MS;
      const attemptTimeoutMs =
        operation.async !== undefined
          ? ASYNC_SUBMIT_TIMEOUT_MS
          : hadAsync
            ? syncAttemptCapMs
            : Math.min(syncAttemptCapMs, Math.max(1_000, timeLeft(now)));

      const step: AttemptStep = yield* runAttemptEffect(
        services,
        call,
        {
          teamId: request.teamId,
          provider: operation.provider,
          operation: operation.key,
          sending,
        },
        (attempt) =>
          Effect.gen(function* () {
            if (billedHoldOf(sending) !== undefined) {
              // A call that needs more funds to go on ends here, with what it was charged so far.
              const unfunded = yield* Effect.tryPromise(() =>
                attempt.reserve(),
              );
              if (unfunded !== undefined) {
                return {
                  kind: "done" as const,
                  result: yield* Effect.tryPromise(() =>
                    attempt.unfunded(unfunded),
                  ),
                };
              }
            }
            if (operation.async !== undefined) {
              return yield* runAsyncAttemptEffect(attempt, {
                services,
                teamId: request.teamId,
                sending,
                operation,
                request: candidate.request,
                input: candidate.input,
                served,
                submitTimeoutMs: attemptTimeoutMs,
                ...(request.waitMs === undefined
                  ? {}
                  : { waitMs: request.waitMs }),
                canFallback,
                syncNow,
              });
            }
            const sent: SendResult | undefined = yield* Effect.tryPromise(() =>
              send(services, {
                teamId: request.teamId,
                sending,
                request: candidate.request,
                // Never more than the call has left, or it would be taken to be lost while it is waiting.
                timeoutMs: attemptTimeoutMs,
              }),
            ).pipe(Effect.orElseSucceed(() => undefined));
            const judged = yield* Effect.tryPromise(() =>
              judgeAttempt(
                attempt,
                operation,
                sent,
                { input: candidate.input, providers: services.catalog },
                served,
              ),
            );
            if (judged.kind === "repair") {
              return {
                kind: "done" as const,
                result: yield* Effect.tryPromise(() =>
                  attempt.repair(judged.ended, judged.reason),
                ),
              };
            }
            const { final } = judged;
            if (final.kind === "succeeded") {
              return {
                kind: "done" as const,
                result: yield* Effect.tryPromise(() =>
                  attempt.settle(judged.ended, final, judged.content),
                ),
              };
            }
            return {
              kind: "next" as const,
              call: yield* Effect.tryPromise(() => attempt.close(judged.ended)),
              final,
            };
          }),
      );
      if (step.kind === "done") return step.result;
      if (operation.async !== undefined) hadAsync = true;
      call = step.call;
      const { final } = step;
      last = final;
      const goesOn =
        final.kind === "no_result" ||
        (final.kind === "failed" &&
          (GOES_ON.includes(final.error.code) ||
            final.error.code === "call_expired" ||
            (final.error.code === "outcome_unknown" &&
              operation.effect === "read") ||
            (final.error.code === "internal_error" &&
              sending.kind === "duang")));
      if (goesOn && canFallback) continue;
      return yield* Effect.tryPromise(() =>
        concludeCall(services, call, endOf(final, call)),
      );
    }
    throw new Error("A capability call has a candidate");
  });
}

/**
 * How the call ends once no provider is left to ask. One that was asked and failed says why; more
 * than one says that all did, and each attempt is on the call. `unasked` is that one was left
 * unasked for want of time.
 */
function endOf(last: Final, call: Call, unasked = false): Final {
  // Preserve `checkStatus` invariants: `outcome_unknown` and `call_expired` must match the last
  // attempt's outcome verbatim even when later candidates were left unasked.
  if (
    last.kind === "failed" &&
    (last.error.code === "outcome_unknown" ||
      last.error.code === "call_expired")
  )
    return last;
  // A provider that was left unasked for want of time is one that may have had the answer, so
  // that nothing was found is not said.
  if (unasked)
    return { kind: "failed", error: callError("all_providers_failed") };
  if (
    last.kind === "failed" &&
    call.attempts.length > 1 &&
    (GOES_ON.includes(last.error.code) || last.error.code === "internal_error")
  )
    return { kind: "failed", error: callError("all_providers_failed") };
  return last;
}

/** The deployment's price for the most the attempt can use. */
async function priceOf<Tx>(
  services: ExecutionServices<Tx>,
  request: CapabilityRequest,
  candidate: Extract<Candidate, { kind: "procured" }>,
): Promise<MicroUsd> {
  const { procurement } = services;
  if (procurement === undefined)
    throw new Error("Only a deployment that sells calls offers its account");
  const amount = await procurement.price({
    teamId: request.teamId,
    provider: candidate.operation.provider,
    operation: candidate.operation.key,
    bounds: candidate.bounds,
  });
  if (!isMicroUsd(amount))
    throw new Error("A price is a whole number of micro-dollars");
  return amount;
}
