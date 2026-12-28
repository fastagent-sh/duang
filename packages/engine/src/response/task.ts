import {
  DefinitionError,
  type Input,
  type InputData,
  type InputOut,
  type Operation,
  type ProviderResponse,
  runDefinition,
} from "../definition/definition";
import { inputData } from "../request/request";

export type TaskState = "running" | "succeeded" | "failed" | "billed_failure";

function asyncOf(operation: Operation): NonNullable<Operation["async"]> {
  if (operation.async === undefined)
    throw new Error(`${operation.id} is not asynchronous`);
  return operation.async;
}

/** The task the provider accepted, or undefined when its response has none. */
export function taskOf(
  operation: Operation,
  input: Input,
  response: ProviderResponse,
): string | undefined {
  const rules = asyncOf(operation);
  const value = runDefinition(`The task of ${operation.id}`, () =>
    rules.task({ input, response }),
  );
  if (value === null || value === undefined) return undefined;
  if (typeof value !== "string" && typeof value !== "number")
    throw new DefinitionError("A task id must be a string or a number");
  const id = String(value);
  return id === "" ? undefined : id;
}

/** The input for the operation that asks how the task is going. */
export function pollInputOf(
  operation: Operation,
  input: Input,
  task: string,
): InputData {
  const { poll } = asyncOf(operation);
  return known(
    runDefinition(`The poll of ${operation.id}`, () =>
      poll.input({ input, task }),
    ),
    "poll",
  );
}

/** What the provider's answer to a poll says; anything it does not name is still running. */
export function taskStateOf(
  operation: Operation,
  input: Input,
  task: string,
  response: ProviderResponse,
): TaskState {
  const rules = asyncOf(operation);
  const value = runDefinition(`The task state of ${operation.id}`, () =>
    rules.state({ input, task, response }),
  );
  if (value === null || value === undefined) return "running";
  if (typeof value !== "string" && typeof value !== "number")
    throw new DefinitionError("A task status must be a string or a number");
  const said = String(value);
  if (rules.succeeded.includes(said)) return "succeeded";
  if (rules.billedFailure?.includes(said)) return "billed_failure";
  if (rules.failed.includes(said)) return "failed";
  return "running";
}

/** The input for the operation that returns a finished task's result, if it has to be asked for. */
export function resultInputOf(
  operation: Operation,
  input: Input,
  task: string,
  response: ProviderResponse,
): InputData | undefined {
  const { result } = asyncOf(operation);
  return result === undefined
    ? undefined
    : known(
        runDefinition(`The result of ${operation.id}`, () =>
          result.input({ input, task, response }),
        ),
        "result",
      );
}

/** The input for another operation, which has to say every value it names. */
function known(given: InputOut, what: string): InputData {
  for (const part of ["path", "query", "headers"] as const)
    for (const [field, value] of Object.entries(given[part] ?? {}))
      if (value === null || value === undefined)
        throw new DefinitionError(
          `The ${what} input ${part} ${field} is not known`,
        );
  return inputData(given);
}
