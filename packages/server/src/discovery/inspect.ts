import type { InspectResult } from "@duang-ai/api";
import { closestAddresses, closestIds } from "../lib/closest";
import { teamConnections } from "./connections";
import { capabilityIndexOf, type DiscoveryServices, teamsView } from "./find";
import { healthOfProvider } from "./health";
import { priceOfCapability, priceOfOperation } from "./prices";
import { accessOf } from "./providers";
import { serializeCapability, serializeOperation } from "./serialize";

export type InspectOutcome =
  | { readonly kind: "ok"; readonly result: InspectResult }
  | { readonly kind: "not_found" }
  | { readonly kind: "invalid_method"; readonly detail: string };

/**
 * One capability or operation the team can call, by the id that discovery gave: an id with `/` is
 * an operation's address, with every method it has there (or only `method` when specified), and
 * one with a `.` and no `/` is a capability. A provider is what `discover` gives of it. Lookup is
 * exact.
 */
export async function inspect(
  services: DiscoveryServices,
  teamId: string,
  id: string,
  method?: string,
): Promise<InspectOutcome> {
  const capByName = capabilityIndexOf(services.capabilities).byName;
  if (!id.includes("/") && id.includes(".")) {
    const capability = capByName.get(id);
    if (capability === undefined) return { kind: "not_found" };
    if (method !== undefined)
      return {
        kind: "invalid_method",
        detail: "method is only valid for an operation, not a capability.",
      };
    const view = await teamsView(services, teamId);
    const serving = view.serving(capability.name);
    if (serving.length === 0) return { kind: "not_found" };
    return {
      kind: "ok",
      result: serializeCapability(
        capability,
        await Promise.all(
          serving.map(async (operation) => {
            const access = await accessOf(services, teamId, view, operation);
            return {
              operation,
              provider: view.providersByName.get(operation.provider),
              health: (
                await healthOfProvider(services.health, operation.provider)
              ).operation(operation.key),
              access,
              price: await priceOfCapability(
                services,
                teamId,
                capability,
                operation,
                access,
              ),
            };
          }),
        ),
      ),
    };
  }
  // An address is one provider's, whatever methods it has.
  const view = await teamsView(services, teamId);
  const found = view.operationById(id);
  if (found === undefined) return { kind: "not_found" };
  const { provider, operations: rawAtAddress } = found;
  const billed = await view.billsConnection(provider.name);
  const allAtAddress = billed
    ? (
        await Promise.all(
          rawAtAddress.map(async (op) =>
            (await view.offered(op)) ? op : undefined,
          ),
        )
      ).filter((op) => op !== undefined)
    : rawAtAddress;
  if (allAtAddress.length === 0) return { kind: "not_found" };
  const operations =
    method === undefined
      ? allAtAddress
      : allAtAddress.filter(
          (operation) => operation.request.method.toUpperCase() === method,
        );
  if (operations.length === 0) {
    const available = [
      ...new Set(
        allAtAddress.map((operation) => operation.request.method.toUpperCase()),
      ),
    ];
    return {
      kind: "invalid_method",
      detail: `Method ${method} is not on ${id} (available: ${available.join(", ")}).`,
    };
  }
  const set = view.sets.get(provider.name);
  const health = await healthOfProvider(services.health, provider.name);
  const offered = (name: string | undefined) =>
    name !== undefined && capByName.has(name) ? name : undefined;
  return {
    kind: "ok",
    result: serializeOperation(
      await Promise.all(
        operations.map(async (operation) => {
          const capability = offered(operation.capability?.name);
          const access = await accessOf(services, teamId, view, operation);
          return {
            operation,
            health: health.operation(operation.key),
            access,
            price: await priceOfOperation(services, teamId, operation, access),
            ...(capability === undefined ? {} : { capability }),
          };
        }),
      ),
      provider,
      teamConnections(set, view.now),
    ),
  };
}

/** The ids closest to one that `inspect` found nothing for, of what the team can call, of its kind. */
export async function closestToInspect(
  services: DiscoveryServices,
  teamId: string,
  id: string,
): Promise<string[]> {
  const view = await teamsView(services, teamId);
  if (!id.includes("/"))
    return closestIds(
      id,
      services.capabilities
        .filter((one) => view.serving(one.name).length > 0)
        .map((one) => one.name),
    );
  const visibleIds = (
    await Promise.all(
      view.providers.map(async (provider) =>
        (
          await view.callableOperations(provider)
        ).map((operation) => operation.id),
      ),
    )
  ).flat();
  return closestAddresses(id, visibleIds);
}
