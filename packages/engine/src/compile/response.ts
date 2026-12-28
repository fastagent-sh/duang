import type {
  AsyncDefinition,
  Input,
  Json,
  Operation,
  PaginationDefinition,
} from "../definition/definition";
import { classify } from "../response/response";
import { checkSchema } from "./schema-check";

/** Checks the response rules an operation declares. */
export function checkResponse(operation: Operation): void {
  const { noResult, output, nextStep, pagination } = operation;
  if (noResult !== undefined) {
    only(noResult, ["when", "unreadable", "billed"], "noResult");
    if (noResult.billed !== undefined && typeof noResult.billed !== "boolean")
      throw new Error("noResult.billed is true or false");
    code(noResult.when, "noResult.when");
    if (noResult.unreadable !== undefined)
      code(noResult.unreadable, "noResult.unreadable");
  }
  if (output !== undefined) {
    if (output === null || typeof output !== "object" || Array.isArray(output))
      throw new Error("output is a JSON Schema object");
    checkSchema(output);
  }
  if (nextStep !== undefined) code(nextStep, "nextStep");
  if (pagination !== undefined) checkPagination(pagination);
  if (operation.async !== undefined) checkAsync(operation.async);
}

const NO_INPUT: Input = { path: {}, query: {}, headers: {} };

// What an error can look like to a rule that reads only the body. A 404 is left out: for many
// providers it means that there is nothing, and a rule that says so is right.
const ERROR_STATUSES = [400, 401, 402, 403, 422, 429, 500, 502, 503];
const ERROR_BODIES: readonly Json[] = [{}, null, "", []];
// A GraphQL error comes with a 200, so a rule for one has to name the error that means nothing.
const GRAPHQL_ERROR: Json = {
  data: null,
  errors: [{ message: "Something went wrong" }],
};

// A JSON-RPC error comes with a 200 too.
const JSONRPC_ERROR: Json = {
  jsonrpc: "2.0",
  id: 1,
  error: { code: -32000, message: "Something went wrong" },
};

/**
 * Checks that the no-result rule of an operation is not true of an error. An error has no result
 * in it either, so a rule such as "the address is empty" is true of a refused key and a failed
 * server too, and would read them as "found nothing", which sends a call on to another provider
 * and hides what has to be mended. The rule has to look at the status. This is tried with the
 * operation's whole set of rules, because a failure rule is tried first.
 */
export function checkNoResultIsNotAnError(operation: Operation): void {
  if (operation.noResult === undefined) return;
  const errors: [number, Json][] = ERROR_STATUSES.flatMap((status) =>
    ERROR_BODIES.map((body): [number, Json] => [status, body]),
  );
  if (operation.request.graphql !== undefined)
    errors.push([200, GRAPHQL_ERROR]);
  if (operation.request.jsonrpc !== undefined)
    errors.push([200, JSONRPC_ERROR]);
  for (const [status, body] of errors) {
    let read: ReturnType<typeof classify>;
    try {
      read = classify(operation, NO_INPUT, { status, headers: {}, body });
    } catch {
      // A rule that cannot be evaluated here has not said that it is true.
      continue;
    }
    if (read.kind === "no_result")
      throw new Error(
        `The no-result rule of ${operation.id} is true of an error: status ${status} with ${JSON.stringify(body)} as its body is read as finding nothing. Check the status in it`,
      );
  }
}

function checkPagination(pagination: PaginationDefinition): void {
  only(pagination, ["next"], "pagination");
  code(pagination.next, "pagination.next");
}

function checkAsync(rules: AsyncDefinition): void {
  only(
    rules,
    [
      "task",
      "poll",
      "state",
      "succeeded",
      "failed",
      "billedFailure",
      "result",
      "interval",
    ],
    "async",
  );
  code(rules.task, "async.task");
  code(rules.state, "async.state");
  for (const [what, call] of [
    ["poll", rules.poll],
    ["result", rules.result],
  ] as const) {
    if (call === undefined) continue;
    only(call, ["operation", "input"], `async.${what}`);
    if (typeof call.operation !== "string" || call.operation === "")
      throw new Error(`async.${what} names an operation`);
    code(call.input, `async.${what}.input`);
  }
  const seen = new Set<string>();
  for (const [name, list] of [
    ["succeeded", rules.succeeded],
    ["failed", rules.failed],
    ["billedFailure", rules.billedFailure ?? []],
  ] as const) {
    if (!Array.isArray(list)) throw new Error(`async.${name} is a list`);
    for (const status of list) {
      if (typeof status !== "string" || status === "")
        throw new Error(`async.${name} lists statuses`);
      if (seen.has(status))
        throw new Error(`Status ${status} sorts into more than one list`);
      seen.add(status);
    }
  }
  if (rules.succeeded.length === 0)
    throw new Error("A task has a status that means it succeeded");
  if (
    !Number.isSafeInteger(rules.interval) ||
    rules.interval < 1 ||
    rules.interval > 3600
  )
    throw new Error("async.interval is 1 to 3600 seconds");
}

function hasPaidMeters(operation: Operation): boolean {
  return (
    operation.usage !== undefined &&
    Object.keys(operation.usage.meters).length > 0
  );
}

/**
 * Polling a task must be a free, synchronous read of the same provider (unmetered or with empty
 * meters). Fetching a finished task's result must be a synchronous read of the same provider and
 * may meter usage when the provider bills upon delivery (such as snapshot downloads).
 */
export function checkTasks(operations: readonly Operation[]): void {
  for (const operation of operations) {
    const { async: rules } = operation;
    if (rules === undefined) continue;
    for (const [what, call] of [
      ["poll", rules.poll],
      ["result", rules.result],
    ] as const) {
      if (call === undefined) continue;
      const target = operations.find((other) => other.name === call.operation);
      if (
        target === undefined ||
        target.effect !== "read" ||
        target.async !== undefined ||
        (what === "poll" && hasPaidMeters(target))
      )
        throw new Error(
          what === "poll"
            ? `${operation.name}: poll must be an unmetered or free synchronous read operation of the provider`
            : `${operation.name}: result must be a synchronous read operation of the provider`,
        );
    }
  }
}

function code(value: unknown, what: string): void {
  if (typeof value !== "function") throw new Error(`${what} is a function`);
}

function only(value: object, allowed: readonly string[], what: string): void {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error(`${what} is an object`);
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) throw new Error(`Unknown ${what} field ${key}`);
}
