import { type CostStep, costPath } from "../definition/cost-path";
import {
  DefinitionError,
  type Input,
  type Json,
  type Operation,
  type ProviderResponse,
  runDefinition,
} from "../definition/definition";

/** What a provider said it charged the account a call was made with, as it said it. */
export interface ProviderCost {
  /** A decimal string, such as `1` or `0.005`. */
  readonly amount: string;
  /** `usd`, or the provider's own unit, such as `credits`. */
  readonly unit: string;
}

/** Read from the original response; undefined when the definition or the provider does not say. */
export function providerCostOf(
  operation: Operation,
  input: Input,
  response: ProviderResponse,
): ProviderCost | undefined {
  const { cost } = operation;
  if (cost === undefined) return undefined;
  const value = runDefinition(`What ${operation.id} said it charged`, () =>
    cost.amount({ input, response }),
  );
  if (value === null) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > Number.MAX_SAFE_INTEGER
  )
    throw new DefinitionError("A cost must be a number that is not negative");
  return { amount: decimal(value), unit: cost.unit };
}

/** The response body without the fields the provider says what it charged in. */
export function withoutCost(operation: Operation, body: Json): Json {
  const { cost } = operation;
  if (cost === undefined) return body;
  return cost.fields.reduce(
    (kept, field) => without(kept, costPath(field)),
    body,
  );
}

/** `value` without the member that `steps` end at, wherever the path reaches it. */
function without(value: Json, steps: readonly CostStep[]): Json {
  const [step, ...rest] = steps;
  if (
    step === undefined ||
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    !Object.hasOwn(value, step.name)
  )
    return value;
  const kept: Record<string, Json> = {};
  for (const [name, member] of Object.entries(value)) {
    if (name !== step.name) kept[name] = member;
    else if (rest.length === 0) continue;
    else if (step.each)
      kept[name] = Array.isArray(member)
        ? member.map((element) => without(element, rest))
        : member;
    else kept[name] = without(member, rest);
  }
  return kept;
}

/** Without an exponent, and no more digits than the number has. */
function decimal(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(12).replace(/0+$/, "");
}
