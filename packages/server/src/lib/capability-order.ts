import type { Catalog, Operation } from "@duang-ai/engine/definition";

/**
 * For a capability, the providers a call asks, in the order it asks them, which is how a deployment
 * says it would rather be served by one provider than another. A capability that is not here is
 * asked of its providers in the order of the providers. A call that names its own order is asked in
 * that order, whatever is here.
 */
export type CapabilityOrder = Readonly<Record<string, readonly string[]>>;

/**
 * Holds an order to the catalog it is for, so that one that no longer fits is found when the server
 * starts and not when a call goes to the wrong provider: each capability in it exists, and its list
 * names every provider that serves it once and no other.
 */
export function checkCapabilityOrder(
  catalog: Catalog,
  order: CapabilityOrder,
): void {
  const problems: string[] = [];
  for (const [name, listed] of Object.entries(order)) {
    if (catalog.capability(name) === undefined) {
      problems.push(`${name} is not a capability`);
      continue;
    }
    const serving = new Set<string>(
      catalog.serving(name).map((operation) => operation.provider),
    );
    const repeated = listed.filter((one, at) => listed.indexOf(one) !== at);
    const missing = [...serving].filter((one) => !listed.includes(one));
    const other = [...new Set(listed)].filter((one) => !serving.has(one));
    if (repeated.length > 0)
      problems.push(`${name} lists ${[...new Set(repeated)].join(", ")} twice`);
    if (missing.length > 0)
      problems.push(`${name} does not list ${missing.join(", ")}`);
    if (other.length > 0)
      problems.push(`${name} lists ${other.join(", ")}, which do not serve it`);
  }
  if (problems.length > 0)
    throw new Error(
      `The order of providers does not fit the catalog: ${problems.join("; ")}`,
    );
}

/**
 * The operations that serve a capability in the order a call asks them: the order the deployment
 * gave for it, or the order they were given in when it gave none.
 */
export function inCapabilityOrder(
  order: CapabilityOrder | undefined,
  capability: string,
  operations: readonly Operation[],
): Operation[] {
  const listed = order?.[capability];
  if (listed === undefined) return [...operations];
  const rank = (operation: Operation) => {
    const at = listed.indexOf(operation.provider);
    return at === -1 ? listed.length : at;
  };
  return operations
    .map((operation, index) => ({ operation, index }))
    .sort((a, b) => rank(a.operation) - rank(b.operation) || a.index - b.index)
    .map(({ operation }) => operation);
}
