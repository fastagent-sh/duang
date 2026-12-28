import type { Capability, Operation } from "@duang-ai/engine/definition";
import {
  capabilityIndexOf,
  type DiscoveryServices,
  type TeamsView,
  teamsView,
} from "./find";
import {
  type ProviderState,
  stateOfOperation,
  syncStateOfOperation,
} from "./providers";

/** What a call to a capability would meet: a provider that can serve it, one that stopped, or none. */
export type CapabilityState = "ready" | "needs_attention" | "not_set_up";

/** One way a capability is served: an operation of a provider, and whether it can be called now. */
export interface Serving {
  readonly operation: Operation;
  readonly state: ProviderState;
}

/** A capability that some source serves, and how a call to it would be served. */
export interface CapabilityView {
  readonly capability: Capability;
  readonly state: CapabilityState;
  /** The sources that serve it, in the order a call asks them. */
  readonly serving: readonly Serving[];
}

/**
 * The order a call asks the sources: the team's own accounts and what needs none, in the order of
 * the providers, then the deployment's account, and last what cannot be asked until it is
 * connected.
 */
function inCallOrder(serving: readonly Serving[]): Serving[] {
  if (serving.length <= 1) return [...serving];
  const rank = (one: Serving) =>
    one.state === "deployment" ? 1 : one.state === "not_connected" ? 2 : 0;
  let ordered = true;
  let prev = rank(serving[0] as Serving);
  for (let i = 1; i < serving.length; i++) {
    const cur = rank(serving[i] as Serving);
    if (cur < prev) {
      ordered = false;
      break;
    }
    prev = cur;
  }
  if (ordered) return [...serving];
  return serving
    .map((one, index) => ({ one, index }))
    .sort((a, b) => rank(a.one) - rank(b.one) || a.index - b.index)
    .map(({ one }) => one);
}

/** A call meets the first source that can be asked, and a connection that stopped is not passed over. */
function stateOf(serving: readonly Serving[]): CapabilityState {
  const met = serving[0];
  if (met === undefined || met.state === "not_connected") return "not_set_up";
  return met.state === "stopped" ? "needs_attention" : "ready";
}

function viewOfSync(
  services: DiscoveryServices,
  view: TeamsView,
  capability: Capability,
): CapabilityView | undefined | null {
  const operations = view.serving(capability.name);
  // A capability nobody serves can only be refused.
  if (operations.length === 0) return undefined;
  const raw: Serving[] = new Array(operations.length);
  for (let i = 0; i < operations.length; i++) {
    const operation = operations[i] as Operation;
    const state = syncStateOfOperation(services, view, operation);
    if (state === undefined) return null;
    raw[i] = { operation, state };
  }
  const serving = inCallOrder(raw);
  return { capability, state: stateOf(serving), serving };
}

async function viewOf(
  services: DiscoveryServices,
  teamId: string,
  view: Awaited<ReturnType<typeof teamsView>>,
  capability: Capability,
): Promise<CapabilityView | undefined> {
  const sync = viewOfSync(services, view, capability);
  if (sync !== null) return sync;
  const operations = view.serving(capability.name);
  const serving = inCallOrder(
    await Promise.all(
      operations.map(async (operation) => ({
        operation,
        state: await stateOfOperation(services, teamId, view, operation),
      })),
    ),
  );
  return { capability, state: stateOf(serving), serving };
}

/** The capabilities the team's sources serve, in the order the capabilities are given; from `view` when it is read already. */
export async function listCapabilities(
  services: DiscoveryServices,
  teamId: string,
  given?: TeamsView,
  capabilities: readonly Capability[] = services.capabilities,
): Promise<CapabilityView[]> {
  const view = given ?? (await teamsView(services, teamId));
  if (services.offers === undefined) {
    const out: CapabilityView[] = [];
    for (let i = 0; i < capabilities.length; i++) {
      const one = viewOfSync(services, view, capabilities[i] as Capability);
      if (one !== undefined && one !== null) out.push(one);
    }
    return out;
  }
  const all = await Promise.all(
    capabilities.map((capability) =>
      viewOf(services, teamId, view, capability),
    ),
  );
  return all.filter((one) => one !== undefined);
}

/** One capability, when some source of the team serves it. */
export async function findCapability(
  services: DiscoveryServices,
  teamId: string,
  name: string,
): Promise<CapabilityView | undefined> {
  const capability = capabilityIndexOf(services.capabilities).byName.get(name);
  if (capability === undefined) return undefined;
  return viewOf(
    services,
    teamId,
    await teamsView(services, teamId),
    capability,
  );
}
