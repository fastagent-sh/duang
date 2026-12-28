import { type CostStep, costPath } from "../definition/cost-path";
import type {
  CostDefinition,
  JsonSchema,
  ResolvedUsage,
  UsageDefinition,
} from "../definition/definition";

/** Checks the shape of a provider's usage default once, before any operation inherits it. */
export function checkProviderUsage(usage: UsageDefinition | undefined): void {
  if (usage !== undefined) checkUsage(usage);
}

/**
 * Applies the provider's default to an operation. Returns undefined when neither has one: the
 * operation is not metered. What the code gives is checked when it runs.
 */
export function resolveUsage(
  provider: UsageDefinition | undefined,
  operation: UsageDefinition | undefined,
  /** The operation works without a credential. */
  anonymous: boolean,
): ResolvedUsage | undefined {
  if (operation !== undefined) checkUsage(operation);
  if (anonymous) {
    // With no credential nobody can be billed, so a public route is never metered.
    if (operation !== undefined)
      throw new Error("An operation that needs no credential is not billed");
    return undefined;
  }
  if (operation === undefined && provider === undefined) return undefined;
  const called = operation?.called ?? provider?.called;
  const meters = operation?.meters ?? provider?.meters ?? {};
  return { ...(called === undefined ? {} : { called }), meters };
}

function checkUsage(usage: UsageDefinition): void {
  only(usage, ["called", "meters"], "usage");
  if (usage.called !== undefined) code(usage.called, "called");
  if (usage.meters === undefined) return;
  if (typeof usage.meters !== "object" || usage.meters === null)
    throw new Error("meters maps each name to a meter");
  for (const [name, meter] of Object.entries(usage.meters)) {
    if (name.trim() === "") throw new Error("A meter needs a name");
    only(meter, ["estimate", "count"], `meter ${name}`);
    // Both are needed: without an estimate nothing can be held before the call, and without a
    // count nothing can be settled after it.
    code(meter.estimate, `The estimate of meter ${name}`);
    code(meter.count, `The count of meter ${name}`);
  }
}

/** Checks the shape of a provider's cost default once, before any operation inherits it. */
export function checkProviderCost(cost: CostDefinition | undefined): void {
  if (cost !== undefined) checkCost(cost);
}

/**
 * Applies the provider's default to an operation, and checks that the output the caller is
 * promised has none of the fields the cost is said in, which are taken out of it.
 */
export function resolveCost(
  provider: CostDefinition | undefined,
  operation: CostDefinition | undefined,
  given: {
    readonly output: JsonSchema | undefined;
    /** The operation works without a credential. */
    readonly anonymous: boolean;
  },
): CostDefinition | undefined {
  if (operation !== undefined) checkCost(operation);
  if (given.anonymous) {
    // With no credential no account is charged, so there is nothing to tell.
    if (operation !== undefined)
      throw new Error("An operation that needs no credential is not charged");
    return undefined;
  }
  const cost = operation ?? provider;
  if (cost === undefined) return undefined;
  const { output } = given;
  for (const field of cost.fields)
    if (declares(output, costPath(field)))
      throw new Error(
        `${field} is taken out of what the caller gets, so the output cannot have it`,
      );
  return cost;
}

/** Whether the output schema promises the member that the path ends at. */
function declares(
  schema: JsonSchema | undefined,
  steps: readonly CostStep[],
): boolean {
  const [step, ...rest] = steps;
  if (step === undefined || typeof schema !== "object" || schema === null)
    return false;
  const properties = schema.properties as
    | Record<string, JsonSchema>
    | undefined;
  if (properties === undefined || !Object.hasOwn(properties, step.name))
    return false;
  if (rest.length === 0) return true;
  const member = properties[step.name];
  if (!step.each) return declares(member, rest);
  const items =
    typeof member === "object" && member !== null ? member.items : undefined;
  return declares(items as JsonSchema | undefined, rest);
}

function checkCost(cost: CostDefinition): void {
  only(cost, ["amount", "unit", "fields"], "cost");
  code(cost.amount, "amount");
  if (typeof cost.unit !== "string" || !/^[a-z][a-z_]*$/.test(cost.unit))
    throw new Error("A cost's unit is a lower-case name, such as usd");
  if (!Array.isArray(cost.fields) || cost.fields.length === 0)
    throw new Error("A cost names the fields of the body it is said in");
  for (const field of cost.fields) {
    if (typeof field !== "string" || field === "")
      throw new Error("A cost's field is a field of the response body");
    costPath(field);
  }
}

function code(value: unknown, what: string): void {
  if (typeof value !== "function") throw new Error(`${what} is a function`);
}

function only(value: object, allowed: readonly string[], what: string): void {
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) throw new Error(`Unknown ${what} field ${key}`);
}
