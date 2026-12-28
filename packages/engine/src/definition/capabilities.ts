import type { Capability, Provider } from "./definition";

/**
 * What spans providers and capabilities, which a catalog checks when it loads: every capability
 * has one name, and every operation that serves a capability serves one that exists. Whether what
 * an operation maps is accepted is for `verifyCapabilities`, which runs the capability's examples
 * and is done where the catalog is built, not each time one is loaded; whether what it gives is
 * what the capability promises is checked on every answer.
 */
export function checkCapabilities(
  providers: readonly Provider[],
  capabilities: readonly Capability[],
): void {
  const names = new Set<string>();
  for (const capability of capabilities) {
    if (names.has(capability.name)) throw new Error("Duplicate capability");
    names.add(capability.name);
  }
  for (const provider of providers)
    for (const operation of provider.operations) {
      const served = operation.capability;
      if (served !== undefined && !names.has(served.name))
        throw new Error(
          `${operation.id} serves ${served.name}, which is not a capability`,
        );
    }
}
