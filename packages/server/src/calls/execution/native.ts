import { isAnonymous } from "@duang-ai/engine/credential-need";
import type { HttpMethod, Input, Provider } from "@duang-ai/engine/definition";
import { undescribedParameters } from "@duang-ai/engine/input";
import { parseAddress, pathParts, segmentFits } from "@duang-ai/engine/match";
import { assembleNative } from "@duang-ai/engine/native";
import { readRequest } from "@duang-ai/engine/parse";
import { Effect } from "effect";
import { selectConnection } from "../../connections/selection";
import type { SendResult } from "../../credentials/service";
import { closestIds } from "../../lib/closest";
import { callError } from "../error";
import type { CallResult } from "../result";
import { echoUrl } from "../target";
import { runAsyncAttemptEffect } from "./async-task";
import type { InFlightAttempt } from "./attempt";
import { ASYNC_SUBMIT_TIMEOUT_MS } from "./capability";
import type { ExecutionServices, NativeCallRequest } from "./contract";
import { runAttemptScoped } from "./lifecycle";
import { type Concluded, concludeAttempt } from "./outcome";
import {
  credentialFor,
  holdFor,
  isBilledConnection,
  WRITE_NEEDS_KEY,
} from "./prepare";
import { concludeCall, receiveCall } from "./receive";
import { billedHoldOf, type Sending, send } from "./sending";

/**
 * Sends a provider's own request with the credential chosen for it, as the caller wrote it. A
 * request that is one of the provider's operations is that operation's: the parameters it
 * describes are checked, it is served as the operation is, and its answer is read, metered and
 * paged by the operation's rules. One that is none is the caller's own: its answer is what the
 * provider said, and a response obtained is a call that succeeded whatever its status (§9).
 */
export async function executeNativeCall<Tx>(
  services: ExecutionServices<Tx>,
  request: NativeCallRequest,
): Promise<CallResult> {
  const providers = await services.nativeProviders(request.teamId);
  const assembled = assembleNative(providers, engineForm(request.request));
  const operation =
    assembled.kind === "assembled" && assembled.operation !== undefined
      ? providers.operation(assembled.operation)
      : undefined;
  const receipt = await receiveCall(services, {
    ...request,
    target: {
      kind: "request",
      method: request.request.method,
      url: echoUrl(request.request.url),
      ...(assembled.kind === "assembled"
        ? { provider: assembled.provider }
        : {}),
      ...(operation === undefined ? {} : { operation: operation.key }),
    },
  });
  if (receipt.kind === "answered") return receipt.result;
  const call = receipt.call;
  const fail = (error: ReturnType<typeof callError>) =>
    concludeCall(services, call, { kind: "failed", error });
  const refused = (fields: readonly { at: string; problem: string }[]) =>
    fail(
      callError("invalid_input", {
        fields: fields.map((field) => ({
          ...field,
          at: `/request${wirePointer(field.at)}`,
        })),
      }),
    );

  if (assembled.kind === "invalid_input") return refused(assembled.fields);
  if (assembled.kind === "unknown_provider")
    return fail(callError("unknown_provider"));
  let outbound = assembled.request;
  let input: Input | undefined;
  if (operation !== undefined) {
    const read = readRequest(operation, assembled.request);
    if (read.kind === "invalid_input") return refused(read.fields);
    input = read.input;
    if (read.form !== undefined) outbound = { ...outbound, body: read.form };
  }
  // The operation the address matched says whether it needs a credential; an address that matched
  // none is the provider's own, whose default decides.
  const owner = providers.providers.find(
    (one) => one.name === assembled.provider,
  );
  if (
    operation === undefined &&
    owner !== undefined &&
    assembled.effect === "write" &&
    request.idempotencyKey === undefined
  ) {
    const allowed = methodsAtAddress(owner, assembled.request.url);
    if (allowed.length > 0 && !allowed.includes(assembled.request.method)) {
      const existing = await services.connections.load(
        request.teamId,
        assembled.provider,
      );
      const now = services.now ?? Date.now;
      const selected = selectConnection(existing, {
        teamId: request.teamId,
        provider: assembled.provider,
        ...(request.account === undefined
          ? {}
          : { connectionId: request.account }),
        now: now(),
      });
      if (selected.kind === "none") {
        return fail(
          callError("invalid_input", {
            fields: [
              {
                at: "/request/method",
                problem: `method ${assembled.request.method} is not defined for this path`,
                allowedValues: allowed,
              },
            ],
          }),
        );
      }
    }
  }
  if (assembled.effect === "write" && request.idempotencyKey === undefined)
    return fail(callError("invalid_input", { fields: [WRITE_NEEDS_KEY] }));

  const chosen = await credentialFor(services, {
    teamId: request.teamId,
    provider: assembled.provider,
    anonymous: owner !== undefined && isAnonymous(owner, operation),
    ...(request.account === undefined ? {} : { account: request.account }),
    ...(operation === undefined ? {} : { sold: operation }),
  });
  if (chosen.kind === "concluded") {
    if (
      operation === undefined &&
      owner !== undefined &&
      chosen.final.kind === "needs_user_action" &&
      chosen.final.action.kind === "connect_account" &&
      chosen.final.action.connection === undefined
    ) {
      const mismatch = unlistedMismatchError(
        owner,
        assembled.request.url,
        assembled.request.method,
      );
      if (mismatch !== undefined) return fail(mismatch);
    }
    return concludeCall(services, call, chosen.final);
  }
  let sending: Sending;
  if (chosen.kind === "procured") {
    if (operation === undefined || input === undefined)
      throw new Error(
        "Only an operation is served with the deployment's account",
      );
    const undescribed = undescribedParameters(operation, input);
    if (undescribed.length > 0) return refused(undescribed);
    const held = await holdFor(services, request, operation, input);
    if (held.kind === "concluded")
      return concludeCall(services, call, held.final);
    sending = { kind: "duang", hold: held.amount };
  } else if (
    chosen.sending.kind === "connection" &&
    (await isBilledConnection(services, request.teamId, assembled.provider))
  ) {
    // A provider whose team OAuth connections bill the deployment's own OAuth app may only run
    // metered operations offered by procurement, never unlisted paths or unpriced operations.
    if (
      operation === undefined ||
      input === undefined ||
      operation.usage === undefined ||
      services.procurement === undefined ||
      !(await services.procurement.offers({
        teamId: request.teamId,
        provider: operation.provider,
        operation: operation.key,
      }))
    ) {
      return fail(callError("not_priced"));
    }
    const undescribed = undescribedParameters(operation, input);
    if (undescribed.length > 0) return refused(undescribed);
    const held = await holdFor(services, request, operation, input);
    if (held.kind === "concluded")
      return concludeCall(services, call, held.final);
    sending = {
      kind: "connection",
      connection: chosen.sending.connection,
      hold: held.amount,
    };
  } else sending = chosen.sending;

  return runAttemptScoped(
    services,
    call,
    {
      teamId: request.teamId,
      provider: assembled.provider,
      ...(operation === undefined ? {} : { operation: operation.key }),
      sending,
    },
    async (attempt) => {
      if (billedHoldOf(sending) !== undefined) {
        const unfunded = await attempt.reserve();
        if (unfunded !== undefined) return attempt.unfunded(unfunded);
      }
      if (
        operation !== undefined &&
        input !== undefined &&
        operation.async !== undefined
      ) {
        const syncNow = Effect.sync(() => (services.now ?? Date.now)());
        const step = await Effect.runPromise(
          runAsyncAttemptEffect(attempt, {
            services,
            providers,
            teamId: request.teamId,
            sending,
            operation,
            request: outbound,
            input,
            submitTimeoutMs: ASYNC_SUBMIT_TIMEOUT_MS,
            ...(request.waitMs === undefined ? {} : { waitMs: request.waitMs }),
            canFallback: false,
            syncNow,
          }),
        );
        if (step.kind === "done") return step.result;
        return concludeCall(services, step.call, step.final);
      }
      let sent: SendResult | undefined;
      try {
        sent = await send(services, {
          teamId: request.teamId,
          sending,
          request: outbound,
        });
      } catch {
        // The credential service did not answer, so whether a request left is not known.
        sent = undefined;
      }
      if (operation !== undefined && input !== undefined)
        return concludeAttempt(attempt, operation, sent, { input, providers });
      const judged = judgeNative(attempt, sent);
      return judged.kind === "repair"
        ? attempt.repair(judged.ended, judged.reason)
        : attempt.settle(judged.ended, judged.final, judged.content);
    },
  );
}

/** How an attempt of a request that matches no operation ended. */
export function judgeNative<Tx>(
  attempt: InFlightAttempt<Tx>,
  sent: SendResult | undefined,
): Concluded {
  const failed = (
    cause: "duang" | "provider",
    error: ReturnType<typeof callError>,
  ): Concluded => ({
    kind: "settle",
    ended: attempt.end({ kind: "failed", cause, disclosed: false, error }),
    final: { kind: "failed", error },
  });
  if (sent === undefined || sent.kind === "no_answer")
    return {
      kind: "settle",
      ended: attempt.end({ kind: "unknown" }),
      final: { kind: "failed", error: callError("outcome_unknown") },
    };
  if (sent.kind === "not_sent") {
    // The provider's authorization server will not renew the connection's token: whoever
    // approved it has to approve it again.
    if (sent.reason === "authorization_revoked")
      return {
        kind: "repair",
        ended: attempt.end({
          kind: "failed",
          cause: "provider",
          disclosed: false,
          error: callError("provider_rejected"),
        }),
        reason: "authorization_revoked",
      };
    if (
      sent.reason === "authorization_unavailable" ||
      sent.reason === "unreachable"
    )
      return failed(
        "provider",
        callError("provider_unavailable", {
          recovery: "retry",
          scope: "provider",
        }),
      );
    if (sent.reason === "definition_changed")
      // The secret no longer matches what the definition says about it: only pasting it again
      // makes it usable.
      return {
        kind: "repair",
        ended: attempt.end({
          kind: "failed",
          cause: "duang",
          disclosed: false,
          error: callError("internal_error"),
        }),
        reason: "credential_refused",
      };
    return failed("duang", callError("internal_error"));
  }
  if (sent.kind === "refused") {
    // The provider answered, and what it said cannot be passed on safely. Asking again for the
    // same thing gets the same answer: what has to change is what is asked for.
    if (sent.reason === "too_large" || sent.reason === "unsupported_content")
      return failed(
        "provider",
        callError("provider_rejected", {
          fields: [
            {
              at: "/request",
              problem:
                sent.reason === "too_large"
                  ? "asks for a response larger than duang returns (8 MiB)"
                  : "asks for a response that is not JSON or UTF-8 plain text, which is all duang returns",
            },
          ],
        }),
      );
    return failed(
      "provider",
      callError("provider_unavailable", {
        recovery: "retry",
        scope: "provider",
      }),
    );
  }
  const { content } = sent;
  const { status } = content.http;
  return {
    kind: "settle",
    ended: attempt.end({
      kind: "received",
      status,
      // What a response is billed as, were the credential one that is billed: the provider's
      // own status, since nothing else about a native answer is read.
      billing:
        status < 400
          ? { kind: "succeeded" }
          : {
              kind: "failed",
              cause: status < 500 ? "caller" : "provider",
              disclosed: false,
            },
    }),
    final: { kind: "succeeded" },
    content: {
      http: content.http,
      ...(content.data === undefined ? {} : { data: content.data }),
    },
  };
}

/** The engine names the binary body in TypeScript's way. */
export function engineForm(
  request: NativeCallRequest["request"],
): Record<string, unknown> {
  const form: Record<string, unknown> = {};
  // A field that was not sent is not there, rather than there and undefined.
  for (const [name, value] of Object.entries(request))
    if (value !== undefined)
      form[name === "body_base64" ? "bodyBase64" : name] = value;
  return form;
}

function placementOf(
  provider: Provider,
  url: string,
): { readonly baseUrl: string; readonly path: string } | undefined {
  const address = parseAddress(url);
  if (address === undefined) return undefined;
  let placement: { baseUrl: string; path: string } | undefined;
  for (const baseUrl of provider.hosts) {
    const base = new URL(baseUrl);
    if (base.origin !== address.origin) continue;
    const prefix = base.pathname.replace(/\/$/, "");
    const path =
      address.path === prefix
        ? "/"
        : address.path.startsWith(`${prefix}/`)
          ? address.path.slice(prefix.length)
          : undefined;
    if (path === undefined) continue;
    if (placement === undefined || baseUrl.length > placement.baseUrl.length)
      placement = { baseUrl, path };
  }
  return placement;
}

export function methodsAtAddress(
  provider: Provider,
  url: string,
): HttpMethod[] {
  const placement = placementOf(provider, url);
  if (placement === undefined) return [];
  const parts = pathParts(placement.path);
  const methods = new Set<HttpMethod>();
  for (const op of provider.operations) {
    if (op.request.baseUrl !== placement.baseUrl) continue;
    const pattern = pathParts(op.request.path);
    if (
      pattern.length === parts.length &&
      pattern.every((part, i) => segmentFits(part, parts[i] ?? ""))
    ) {
      methods.add(op.request.method);
    }
  }
  return [...methods];
}

export function unlistedMismatchError(
  owner: Provider,
  url: string,
  method: HttpMethod,
): ReturnType<typeof callError> | undefined {
  const allowed = methodsAtAddress(owner, url);
  if (allowed.length > 0 && !allowed.includes(method)) {
    return callError("invalid_input", {
      fields: [
        {
          at: "/request/method",
          problem: `method ${method} is not defined for this path`,
          allowedValues: allowed,
        },
      ],
    });
  }
  const placement = placementOf(owner, url);
  if (placement === undefined) return undefined;
  // Match only against paths on the same baseUrl so a long hostname does not inflate edit distance.
  const sameHostOps = owner.operations.filter(
    (op) => op.request.baseUrl === placement.baseUrl,
  );
  const byPath = new Map<string, string>();
  for (const op of sameHostOps) {
    if (!byPath.has(op.request.path)) byPath.set(op.request.path, op.id);
  }
  const nearPaths = closestIds(placement.path, byPath.keys());
  const near = nearPaths
    .map((p) => byPath.get(p))
    .filter((id): id is string => id !== undefined);
  if (near.length > 0) {
    return callError("unknown_operation", { didYouMean: near });
  }
  return undefined;
}

export function wirePointer(at: string): string {
  return at === "/bodyBase64" || at.startsWith("/bodyBase64/")
    ? `/body_base64${at.slice("/bodyBase64".length)}`
    : at;
}
