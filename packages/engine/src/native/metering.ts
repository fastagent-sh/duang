import {
  DefinitionError,
  type Input,
  type Operation,
  type ProviderResponse,
  runDefinition,
} from "../definition/definition";

/**
 * Quantities by meter name, in the provider's own terms. None of them is money: what a quantity
 * costs is for whoever sells the call.
 */
export type Quantities = Readonly<Record<string, number>>;

export type Bounds =
  /** The operation has no usage, so it is not metered and cannot be sold. */
  | { readonly kind: "unmetered" }
  /** The most each meter can come to. The call itself is billed at most once. */
  | { readonly kind: "bounded"; readonly meters: Quantities }
  /** The meters the input does not bound. */
  | { readonly kind: "unbounded"; readonly meters: readonly string[] };

/** The most a call can use, from its input. */
export function boundsOf(operation: Operation, input: Input): Bounds {
  const { usage } = operation;
  if (usage === undefined) return { kind: "unmetered" };
  const meters: Record<string, number> = {};
  const unbounded: string[] = [];
  for (const [name, meter] of Object.entries(usage.meters)) {
    const value = runDefinition(
      `The estimate of ${name} for ${operation.id}`,
      () => meter.estimate(input),
    );
    if (value === null) unbounded.push(name);
    else meters[name] = quantity(value, `The estimate of ${name}`);
  }
  return unbounded.length === 0
    ? { kind: "bounded", meters }
    : { kind: "unbounded", meters: unbounded };
}

export type Usage =
  | { readonly kind: "unmetered" }
  | {
      readonly kind: "metered";
      /** Whether the provider billed the call itself. */
      readonly called: boolean;
      /** What each meter came to; a meter missing here was not used. */
      readonly meters: Quantities;
    };

/** What a call used, from the original response, before anything of it is mapped. */
export function usageOf(
  operation: Operation,
  input: Input,
  response: ProviderResponse,
): Usage {
  const { usage } = operation;
  if (usage === undefined) return { kind: "unmetered" };
  const answered = { input, response };
  let called = response.status >= 200 && response.status < 300;
  const { called: billed } = usage;
  if (billed !== undefined) {
    const value = runDefinition(`What ${operation.id} billed`, () =>
      billed(answered),
    );
    if (typeof value !== "boolean")
      throw new DefinitionError("called must be true or false");
    called = value;
  }
  const meters: Record<string, number> = {};
  for (const [name, meter] of Object.entries(usage.meters)) {
    const value = runDefinition(
      `The count of ${name} for ${operation.id}`,
      () => meter.count(answered),
    );
    // Nothing to count means the meter was not used.
    if (value !== null) meters[name] = quantity(value, `The count of ${name}`);
  }
  return { kind: "metered", called, meters };
}

function quantity(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    throw new DefinitionError(`${what} must be a number that is not negative`);
  return value;
}
