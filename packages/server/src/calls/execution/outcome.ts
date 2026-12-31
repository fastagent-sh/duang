import {
  capabilityOutputOf,
  capabilityOutputProblems,
} from "@duang-ai/engine/capability";
import { providerCostOf, withoutCost } from "@duang-ai/engine/cost";
import {
  type Capability,
  type Catalog,
  DefinitionError,
  type Input,
  type Json,
  type Operation,
  type ProviderResponse,
} from "@duang-ai/engine/definition";
import { nextRequest, nextPage as pageAfter } from "@duang-ai/engine/paging";
import { classify, outputProblems } from "@duang-ai/engine/response";
import type { AuthorizationFailure } from "../../connections/connection";
import type { SendResult } from "../../credentials/service";
import type { Call } from "../call";
import type { Final } from "../call-snapshot";
import { issueCursor } from "../cursor";
import { type CallError, callError } from "../error";
import type { CallResult, ResultContent } from "../result";
import type { InFlightAttempt } from "./attempt";

/** How one attempt turned out, before anything of it is stored beyond the attempt itself. */
export type Concluded =
  | {
      readonly kind: "settle";
      /** The call with the attempt ended. */
      readonly ended: Call;
      /** How the call would end with this attempt. */
      readonly final: Final;
      readonly content?: ResultContent;
    }
  /** The connection has to be made again before anything can be sent with it. */
  | {
      readonly kind: "repair";
      readonly ended: Call;
      readonly reason: AuthorizationFailure;
    };

/** What an attempt asked the operation: its input, and the providers its address is among. */
export interface Asked {
  /** Don't synthesize a next request from input outside the paging rule's contract. */
  readonly schemaMismatch?: boolean;
  readonly input: Input;
  readonly providers: Pick<Catalog, "providers">;
}

/** The capability an attempt is made for, which decides what a success is made into. */
export interface ServedCapability {
  readonly capability: Capability;
  /** What the caller asked the capability with. */
  readonly input: Readonly<Record<string, Json>>;
  /** The provider's own answer is kept beside the capability's output. */
  readonly includeData: boolean;
}

/**
 * Ends the call from what the credential service reported about the request. `sent` is absent
 * when it did not answer, so whether a request left is not known.
 */
export async function concludeAttempt<Tx>(
  attempt: InFlightAttempt<Tx>,
  operation: Operation,
  sent: SendResult | undefined,
  asked: Asked,
): Promise<CallResult> {
  const concluded = await judgeAttempt(attempt, operation, sent, asked);
  return concluded.kind === "repair"
    ? attempt.repair(concluded.ended, concluded.reason)
    : attempt.settle(concluded.ended, concluded.final, concluded.content);
}

/** How the attempt ended, and so how the call could end, without ending it. */
export async function judgeAttempt<Tx>(
  attempt: InFlightAttempt<Tx>,
  operation: Operation,
  sent: SendResult | undefined,
  asked: Asked,
  served?: ServedCapability,
): Promise<Concluded> {
  const settle = (
    ended: Call,
    final: Final,
    content?: ResultContent,
  ): Concluded => ({
    kind: "settle",
    ended,
    final,
    ...(content === undefined ? {} : { content }),
  });
  if (sent === undefined || sent.kind === "no_answer") {
    return settle(attempt.end({ kind: "unknown" }), {
      kind: "failed",
      error: callError("outcome_unknown"),
    });
  }
  if (sent.kind === "refused") {
    const error = callError("provider_unavailable", {
      recovery: "switch_provider",
      scope: "provider",
    });
    return settle(
      attempt.end({
        kind: "failed",
        cause: "provider",
        disclosed: false,
        error,
      }),
      { kind: "failed", error },
    );
  }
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
    ) {
      const error = callError("provider_unavailable", {
        recovery: "retry",
        scope: "provider",
      });
      return settle(
        attempt.end({
          kind: "failed",
          cause: "provider",
          disclosed: false,
          error,
        }),
        { kind: "failed", error },
      );
    }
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
    const error = callError("internal_error");
    return settle(
      attempt.end({ kind: "failed", cause: "duang", disclosed: false, error }),
      { kind: "failed", error },
    );
  }

  const { content } = sent;
  const body: Json = (content.data ?? null) as Json;
  const response = {
    status: content.http.status,
    headers: content.http.headers,
    body,
  };
  attempt.told(chargeOf(operation, asked.input, response));
  await attempt.meter(operation, asked.input, response);
  const read = classify(operation, asked.input, response);
  return judgeResponse(attempt, operation, read, asked, response, served);
}

/**
 * What the provider said it charged, when the definition says where. A response that does not say
 * it the way the definition expects tells nothing: what the team was charged is for its own
 * account to show, and is no reason to fail a call the provider answered.
 */
export function chargeOf(
  operation: Operation,
  input: Input,
  response: ProviderResponse,
) {
  try {
    return providerCostOf(operation, input, response);
  } catch (error) {
    if (!(error instanceof DefinitionError)) throw error;
    return undefined;
  }
}

async function judgeResponse<Tx>(
  attempt: InFlightAttempt<Tx>,
  operation: Operation,
  read: ReturnType<typeof classify>,
  asked: Asked,
  response: ProviderResponse,
  served: ServedCapability | undefined,
): Promise<Concluded> {
  const { status } = response;
  attempt.observeManagedResponse(
    operation.key,
    status,
    read.kind === "failed" ? read.error : undefined,
  );
  // What the caller gets never says what the provider charged: the cost is told in one place.
  const body = withoutCost(operation, response.body);
  const failed = (error: CallError): Concluded => ({
    kind: "settle",
    ended: attempt.end({
      kind: "failed",
      cause: "provider",
      disclosed: false,
      error,
    }),
    final: { kind: "failed", error },
  });
  switch (read.kind) {
    case "succeeded": {
      const unusable = () =>
        failed(
          callError("provider_unavailable", {
            recovery: "retry",
            scope: "provider",
            providerStatus: status,
          }),
        );
      // The provider answered, but not in the form the operation promises; passing it on would
      // hand the caller something the definition does not describe.
      if (outputProblems(operation, body).length > 0) return unusable();
      if (served !== undefined) {
        const output = capabilityOutputOf(operation, served.input, response);
        // Likewise for what the capability promises: what the provider said does not make it.
        if (capabilityOutputProblems(served.capability, output).length > 0)
          return unusable();
        // The page after this one is the operation's, and is asked of it alone: its cursor says so.
        let nextCursor: string | null | undefined;
        try {
          if (operation.pagination !== undefined) {
            // A next page the operation does not take is the definition's error.
            nextRequest(asked.providers, operation, asked.input, response);
            const page = pageAfter(operation, asked.input, response);
            nextCursor =
              page.kind === "last"
                ? null
                : await issueCursor(operation.key, page.set, {
                    capability: served.capability.name,
                    input: served.input,
                  });
          }
        } catch (error) {
          if (!(error instanceof DefinitionError)) throw error;
          return unusable();
        }
        return {
          kind: "settle",
          ended: attempt.end({ kind: "succeeded" }),
          final: { kind: "succeeded" },
          content: {
            output,
            ...(served.includeData ? { data: body } : {}),
            ...(nextCursor === undefined ? {} : { nextCursor }),
          },
        };
      }
      let nextPage: ReturnType<typeof nextRequest> | undefined;
      try {
        nextPage =
          operation.pagination === undefined || asked.schemaMismatch
            ? undefined
            : nextRequest(asked.providers, operation, asked.input, response);
      } catch (error) {
        if (!(error instanceof DefinitionError)) throw error;
        // The provider answered, but not so that the next page can be told from it.
        return unusable();
      }
      return {
        kind: "settle",
        ended: attempt.end({ kind: "succeeded" }),
        final: { kind: "succeeded" },
        content: {
          http: { status, headers: response.headers },
          data: body,
          ...(nextPage === undefined ? {} : { nextPage }),
        },
      };
    }
    case "no_result":
      return {
        kind: "settle",
        ended: attempt.end({ kind: "no_result", disclosed: read.billed }),
        final: { kind: "no_result" },
      };
    case "failed":
      switch (read.error) {
        case "credential_refused":
        case "missing_scopes":
          // The deployment's own key was refused: nothing of the team's needs mending, and the
          // team is not charged for what the deployment has to put right.
          if (attempt.sending.kind === "duang") {
            const error = callError("internal_error");
            return {
              kind: "settle",
              ended: attempt.end({
                kind: "failed",
                cause: "duang",
                disclosed: false,
                error,
              }),
              final: { kind: "failed", error },
            };
          }
          // A request that carried no credential has no connection for a person to mend: the
          // provider refusing it is its answer, as any other it rejects a request with.
          if (attempt.sending.kind === "anonymous")
            return failed(
              callError("provider_rejected", {
                providerStatus: status,
                providerResponse: body,
              }),
            );
          return {
            kind: "repair",
            ended: attempt.end({
              kind: "failed",
              cause: "provider",
              disclosed: false,
              error: callError("provider_rejected"),
            }),
            reason: read.error,
          };
        case "rate_limited":
          return failed(
            callError("rate_limited", {
              recovery: "retry",
              scope: "provider",
              ...(read.retryAfterS === undefined
                ? {}
                : { retryAfterS: read.retryAfterS }),
            }),
          );
        case "provider_unavailable":
          return failed(
            callError("provider_unavailable", {
              recovery: "retry",
              scope: "provider",
              providerStatus: status,
            }),
          );
        case "provider_rejected":
          return failed(
            callError("provider_rejected", {
              providerStatus: status,
              providerResponse: body,
            }),
          );
      }
  }
}
