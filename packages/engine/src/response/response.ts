import {
  DefinitionError,
  type FailureKind,
  type Input,
  type Json,
  type NextStep,
  type Operation,
  type ProviderResponse,
  runDefinition,
} from "../definition/definition";
import type { InputFieldError } from "../request/input";
import { present } from "../request/request";
import { schemaProblems, schemaValidator } from "../request/schema";

export type ResponseClass =
  | { readonly kind: "succeeded" }
  | { readonly kind: "no_result"; readonly billed: boolean }
  | {
      readonly kind: "failed";
      readonly error: FailureKind;
      /** From `Retry-After` when it is a number of seconds. */
      readonly retryAfterS?: number;
    };

/**
 * What a provider's response means. The operation's failure rules come first, then its no-result
 * rule, then the status, so a body that says "error" under a 200, or a 404 that means "not found",
 * is read the way the provider meant it. A GraphQL response with `errors` under a 2xx is refused
 * after the no-result rule, which can name the error that means there is nothing.
 */
export function classify(
  operation: Operation,
  input: Input,
  response: ProviderResponse,
): ResponseClass {
  const answered = { input, response };
  const { failure, noResult } = operation;
  if (failure !== undefined) {
    const kind = runDefinition(`The failure rule of ${operation.id}`, () =>
      failure(answered),
    );
    if (kind !== undefined) {
      if (!FAILURE_KINDS.includes(kind))
        throw new DefinitionError(
          `The failure rule of ${operation.id} gave ${String(kind)}`,
        );
      return failed(kind, response);
    }
  }
  if (
    noResult !== undefined &&
    holds(
      () => noResult.when(answered),
      `The no-result rule of ${operation.id}`,
    )
  )
    return { kind: "no_result", billed: noResult.billed ?? false };
  if (
    noResult?.unreadable !== undefined &&
    holds(
      () => noResult.unreadable?.(answered) === true,
      `The unreadable rule of ${operation.id}`,
    )
  )
    return failed("provider_unavailable", response);
  const { status } = response;
  if (
    operation.request.graphql !== undefined &&
    status >= 200 &&
    status < 300 &&
    hasGraphqlErrors(response.body)
  )
    return failed("provider_rejected", response);
  if (
    operation.request.jsonrpc !== undefined &&
    status >= 200 &&
    status < 300 &&
    hasJsonrpcError(response.body)
  )
    return failed("provider_rejected", response);
  if (status >= 200 && status < 300) return { kind: "succeeded" };
  if (status === 401 || status === 403)
    return failed("credential_refused", response);
  if (status === 429) return failed("rate_limited", response);
  if (
    status === 408 ||
    status < 200 ||
    (status >= 300 && status < 400) ||
    status >= 500
  )
    return failed("provider_unavailable", response);
  return failed("provider_rejected", response);
}

// Even with some data, an error means part of what the document asked for is missing.
function hasGraphqlErrors(body: Json): boolean {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return false;
  const { errors } = body as { readonly [key: string]: Json };
  return Array.isArray(errors) && errors.length > 0;
}

/** A JSON-RPC answer that says it failed, which it does with a 200: it has an `error`. */
function hasJsonrpcError(body: Json): boolean {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return false;
  const { error } = body as { readonly [key: string]: Json };
  return typeof error === "object" && error !== null;
}

function failed(error: FailureKind, response: ProviderResponse): ResponseClass {
  const retry = response.headers["retry-after"];
  return {
    kind: "failed",
    error,
    ...(error === "rate_limited" &&
    retry !== undefined &&
    /^\d{1,9}$/.test(retry)
      ? { retryAfterS: Number(retry) }
      : {}),
  };
}

/** What is wrong with a response body, if the operation declares what it should look like. */
export function outputProblems(
  operation: Operation,
  body: Json,
): InputFieldError[] {
  return operation.output === undefined
    ? []
    : schemaProblems(schemaValidator(operation.output), body);
}

/**
 * What to do next, if the operation says. A call is given only when every input for it is known,
 * because a call with a missing field is worse than a message alone.
 */
export function nextStepOf(
  operation: Operation,
  result: {
    readonly input: Input;
    readonly output?: Json;
    readonly data?: Json;
  },
): NextStep | undefined {
  const { nextStep } = operation;
  if (nextStep === undefined) return undefined;
  const step = runDefinition(`The next step of ${operation.id}`, () =>
    nextStep({
      input: result.input,
      output: result.output ?? null,
      data: result.data ?? null,
    }),
  );
  if (step === undefined) return undefined;
  if (
    typeof step.message !== "string" ||
    step.message.trim() === "" ||
    step.message.length > 500 ||
    /\p{Cc}/u.test(step.message)
  )
    throw new DefinitionError(
      `The next step of ${operation.id} has no short message`,
    );
  if (step.call === undefined) return { message: step.message };
  const input = Object.entries(step.call.input);
  return input.some(([, value]) => value === undefined || value === null)
    ? { message: step.message }
    : {
        message: step.message,
        call: {
          operation: step.call.operation,
          input: present(step.call.input) as Record<string, Json>,
        },
      };
}

const FAILURE_KINDS: readonly string[] = [
  "provider_rejected",
  "provider_unavailable",
  "rate_limited",
  "credential_refused",
  "missing_scopes",
];

function holds(rule: () => boolean, what: string): boolean {
  const value = runDefinition(what, rule);
  if (typeof value !== "boolean")
    throw new DefinitionError(`${what} must be true or false`);
  return value;
}
