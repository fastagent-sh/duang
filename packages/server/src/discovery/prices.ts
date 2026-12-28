import type { Access, Price } from "@duang-ai/api";
import {
  checkCapabilityInput,
  operationInputOf,
} from "@duang-ai/engine/capability";
import {
  type Capability,
  Declined,
  type Input,
  type Operation,
} from "@duang-ai/engine/definition";
import { validateInput } from "@duang-ai/engine/input";
import { boundsOf, type Quantities } from "@duang-ai/engine/metering";
import { formatUsd, isMicroUsd } from "@duang-ai/engine/money";
import type { DiscoveryServices } from "./find";

interface PreparedExample {
  readonly example: number;
  readonly input: Input;
  readonly bounds?: Quantities;
}

const operationPreparedCache = new WeakMap<
  Operation,
  readonly PreparedExample[]
>();
const capabilityPreparedCache = new WeakMap<
  Capability,
  WeakMap<Operation, readonly PreparedExample[]>
>();

function prepareExamples(
  operation: Operation,
  inputs: readonly unknown[],
): PreparedExample[] {
  const prepared: PreparedExample[] = [];
  for (let example = 0; example < inputs.length; example++) {
    const given = inputs[example];
    if (given === undefined) continue;
    const checked = validateInput(operation, given);
    if (checked.kind !== "valid") continue;
    const bounds = boundsOf(operation, checked.input);
    prepared.push(
      bounds.kind === "bounded"
        ? { example, input: checked.input, bounds: bounds.meters }
        : { example, input: checked.input },
    );
  }
  return prepared;
}

function preparedOperationExamples(
  operation: Operation,
): readonly PreparedExample[] {
  let cached = operationPreparedCache.get(operation);
  if (cached !== undefined) return cached;
  cached = prepareExamples(operation, operationInputs(operation));
  if (Object.isFrozen(operation)) operationPreparedCache.set(operation, cached);
  return cached;
}

function preparedCapabilityExamples(
  capability: Capability,
  operation: Operation,
): readonly PreparedExample[] {
  let byOp = capabilityPreparedCache.get(capability);
  const cached = byOp?.get(operation);
  if (cached !== undefined) return cached;
  const built = prepareExamples(
    operation,
    capabilityInputs(capability, operation),
  );
  if (Object.isFrozen(capability) && Object.isFrozen(operation)) {
    if (byOp === undefined) {
      byOp = new WeakMap();
      capabilityPreparedCache.set(capability, byOp);
    }
    byOp.set(operation, built);
  }
  return built;
}

async function pricePrepared(
  services: DiscoveryServices,
  teamId: string,
  operation: Operation,
  access: Access,
  prepared: readonly PreparedExample[],
): Promise<Price> {
  const { price } = services;
  const examples: { example: number; usd: string }[] = [];
  for (let i = 0; i < prepared.length; i++) {
    const entry = prepared[i] as PreparedExample;
    if (access === "free") {
      examples.push({ example: entry.example, usd: "0" });
      continue;
    }
    if (entry.bounds === undefined || price === undefined) continue;
    const amount = await price({
      teamId,
      provider: operation.provider,
      operation: operation.key,
      bounds: entry.bounds,
    });
    if (!isMicroUsd(amount))
      throw new Error("A price is a whole number of micro-dollars");
    examples.push({ example: entry.example, usd: formatUsd(amount) });
  }
  // A quantity a provider counts in what it answered is charged as it came to, and what was held
  // for it is only its most: a page read by its tokens is held for a very long page.
  const byUse =
    access !== "free" && Object.keys(operation.usage?.meters ?? {}).length > 0;
  return { charged_by: byUse ? "use" : "call", examples };
}

async function needsPrice(
  services: DiscoveryServices,
  teamId: string,
  operation: Operation,
  access: Access,
): Promise<boolean> {
  if (access === "free") return true;
  if (services.price === undefined) return false;
  if (access === "deployment_account") return true;
  if (
    operation.usage !== undefined &&
    services.billsConnection !== undefined &&
    services.offers !== undefined &&
    (await services.billsConnection({
      teamId,
      provider: operation.provider,
    })) &&
    (await services.offers({
      teamId,
      provider: operation.provider,
      operation: operation.key,
    }))
  ) {
    return true;
  }
  return false;
}

/**
 * What a call to an operation costs the team, for each example given beside it: what the call
 * would hold before it is sent, as a call works it out. A caller can see what a call costs before
 * making one only this way: what a quantity of a provider costs is the deployment's, and a
 * provider's own units, such as its credits, are never shown.
 *
 * `inputs` are the examples' inputs to the operation, by their place among the examples; an
 * example the operation does not take is `undefined`, and has no price.
 */
export async function priceOf(
  services: DiscoveryServices,
  teamId: string,
  operation: Operation,
  access: Access,
  inputs: readonly unknown[],
): Promise<Price> {
  // The team's own account serves it, or must be connected first: nothing is charged here.
  if (!(await needsPrice(services, teamId, operation, access))) return null;
  return pricePrepared(
    services,
    teamId,
    operation,
    access,
    prepareExamples(operation, inputs),
  );
}

/** Cached price computation for an operation's own examples. */
export async function priceOfOperation(
  services: DiscoveryServices,
  teamId: string,
  operation: Operation,
  access: Access,
): Promise<Price> {
  if (!(await needsPrice(services, teamId, operation, access))) return null;
  return pricePrepared(
    services,
    teamId,
    operation,
    access,
    preparedOperationExamples(operation),
  );
}

/** Cached price computation for a capability's examples on a serving operation. */
export async function priceOfCapability(
  services: DiscoveryServices,
  teamId: string,
  capability: Capability,
  operation: Operation,
  access: Access,
): Promise<Price> {
  if (!(await needsPrice(services, teamId, operation, access))) return null;
  return pricePrepared(
    services,
    teamId,
    operation,
    access,
    preparedCapabilityExamples(capability, operation),
  );
}

/** The input a capability's examples ask an operation that serves it with, by the examples' places. */
export function capabilityInputs(
  capability: Capability,
  operation: Operation,
): unknown[] {
  return capability.examples.map((example) => {
    const checked = checkCapabilityInput(capability, example.input);
    if (checked.kind !== "valid") return undefined;
    const given = operationInputOf(operation, checked.input);
    return given instanceof Declined ? undefined : given;
  });
}

/** The inputs of an operation's own examples. */
export function operationInputs(operation: Operation): unknown[] {
  return (operation.examples ?? []).map((example) => example.input);
}
