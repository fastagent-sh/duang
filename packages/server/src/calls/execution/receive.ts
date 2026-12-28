import { newCallId } from "@duang-ai/engine/ids";
import { Call } from "../call";
import type { Final } from "../call-snapshot";
import { type CallError, callError } from "../error";
import { fingerprintOf, replayOf } from "../idempotency";
import { endedIfOverdue, resultOf } from "../read";
import type { CallResult } from "../result";
import { isBilledCredential, type Target } from "../target";
import type { CallRequest, ExecutionServices } from "./contract";

/** What a call needs to be recorded, whatever it asks for. */
export type Received = CallRequest & {
  /** What the call is recorded as being about. */
  readonly target: Target;
};

export type Receipt =
  /** A repeat of a call that ended: what it came to, which nothing is sent or charged again. */
  | { readonly kind: "answered"; readonly result: CallResult }
  | { readonly kind: "started"; readonly call: Call };

/**
 * The call is recorded before anything is decided about it. A repeat of an idempotency key is
 * told what the first call came to, and a repeat of one still being carried out, or a different
 * request under the same key, is refused.
 */
export async function receiveCall<Tx>(
  services: ExecutionServices<Tx>,
  request: Received,
): Promise<Receipt> {
  const now = services.now ?? Date.now;
  const received = now();
  const idempotency =
    request.idempotencyKey === undefined
      ? undefined
      : {
          key: request.idempotencyKey,
          fingerprint: await fingerprintOf(request.sent),
        };
  const call = Call.receive(
    {
      id: newCallId(received),
      teamId: request.teamId,
      keyId: request.keyId,
      surface: "api",
      target: request.target,
      ...(request.metadata === undefined ? {} : { metadata: request.metadata }),
      ...(idempotency === undefined ? {} : { idempotency }),
      maxCost: request.maxCost,
    },
    received,
  );
  const created = await services.calls.create(call);
  if (created.kind !== "existing") return { kind: "started", call };
  if (idempotency === undefined)
    throw new Error("A call without a key repeated");
  // The first call may have lost its process: it is ended, and a retry is told how, not refused for good.
  const first = await endedIfOverdue(services.calls, created.call, received);
  if (first === undefined)
    throw new Error("The call that holds an idempotency key is gone");
  const replay = replayOf(first, idempotency, received);
  switch (replay.kind) {
    case "replay":
      return {
        kind: "answered",
        result: await resultOf(services.results, replay.call, received),
      };
    case "in_progress":
      return {
        kind: "answered",
        result: await reject(
          services,
          request,
          callError("idempotency_conflict"),
        ),
      };
    case "mismatch":
      return {
        kind: "answered",
        result: await reject(
          services,
          request,
          callError("invalid_input", {
            fields: [
              {
                at: "/idempotency_key",
                problem: "was used for a different request",
              },
            ],
          }),
        ),
      };
    case "new":
      throw new Error("A released idempotency key was still held");
  }
}

/** A call that is refused outright: recorded, without the key it was refused for. */
async function reject<Tx>(
  services: ExecutionServices<Tx>,
  request: Received,
  error: CallError,
): Promise<CallResult> {
  const now = services.now ?? Date.now;
  const at = now();
  const call = Call.receive(
    {
      id: newCallId(at),
      teamId: request.teamId,
      keyId: request.keyId,
      surface: "api",
      target: request.target,
      ...(request.metadata === undefined ? {} : { metadata: request.metadata }),
      maxCost: request.maxCost,
    },
    at,
  );
  await services.calls.create(call);
  return concludeCall(services, call, { kind: "failed", error });
}

/** Ends the call as given and tells what it came to. */
export async function concludeCall<Tx>(
  services: ExecutionServices<Tx>,
  call: Call,
  final: Final,
): Promise<CallResult> {
  const now = services.now ?? Date.now;
  const at = now();
  const done = call.finish(final, at);
  await services.calls.save(done, call);
  // A call an attempt of which the team paid for from its funds says what is left of them.
  const { procurement } = services;
  if (
    procurement !== undefined &&
    done.attempts.some((attempt) => isBilledCredential(attempt.credential))
  )
    return done.result(at, {
      balance: await procurement.balance(done.teamId),
    });
  return done.result(at);
}
