import type { Access } from "@duang-ai/api";
import type {
  Operation,
  Provider,
  ProviderKind,
} from "@duang-ai/engine/definition";
import type { ListedCustomProvider } from "../providers/custom/registry";
import {
  type DefaultConnection,
  defaultConnection,
  teamConnections,
} from "./connections";
import {
  type DiscoveryServices,
  providerDiscoveryMeta,
  type TeamsView,
  teamsView,
} from "./find";

export type ProviderState =
  | "connected"
  | "stopped"
  | "free"
  | "deployment"
  | "not_connected";

export interface TeamProviderEntry {
  readonly provider: Provider;
  readonly custom: boolean;
  readonly kind: ProviderKind;
  readonly connection: Exclude<
    DefaultConnection,
    { state: "not_needed" } | { state: "multiple" }
  >;
  readonly state: ProviderState;
  readonly registration?: ListedCustomProvider;
}

/** Synchronous operation state when no `offers` lookup is needed, or `undefined` if `offers` must be queried. */
export function syncStateOfOperation(
  services: DiscoveryServices,
  view: TeamsView,
  operation: Operation,
): ProviderState | undefined {
  const connection = view.connectionToOperation(operation);
  if (connection.state === "active") return "connected";
  if (
    connection.state === "needs_authorization" ||
    connection.state === "multiple"
  )
    return "stopped";
  if (connection.state === "not_needed") return "free";
  if (operation.usage === undefined || services.offers === undefined)
    return "not_connected";
  return undefined;
}

export async function stateOfOperation(
  services: DiscoveryServices,
  _teamId: string,
  view: Awaited<ReturnType<typeof teamsView>>,
  operation: Operation,
): Promise<ProviderState> {
  const sync = syncStateOfOperation(services, view, operation);
  if (sync !== undefined) return sync;
  if (await view.billsConnection(operation.provider)) return "not_connected";
  return (await view.offered(operation)) ? "deployment" : "not_connected";
}

/**
 * Whose account a call to an operation is made with, and whether it can be made now, as an agent
 * is told it: a price of `null` says only that nothing is charged here, not whether the call can
 * be made.
 */
export async function accessOf(
  services: DiscoveryServices,
  teamId: string,
  view: Awaited<ReturnType<typeof teamsView>>,
  operation: Operation,
): Promise<Access> {
  const connection = view.connectionToOperation(operation);
  if (connection.state === "multiple") return "choose_account";
  switch (await stateOfOperation(services, teamId, view, operation)) {
    case "connected":
      return "team_account";
    case "stopped":
      return "reconnect_first";
    case "free":
      return "free";
    case "deployment":
      return "deployment_account";
    case "not_connected":
      return "connect_first";
  }
}

/** The team's providers, each with whether it can be called now; from `view` when it is read already. */
export async function teamProviders(
  services: DiscoveryServices,
  teamId: string,
  given?: TeamsView,
) {
  const view = given ?? (await teamsView(services, teamId));

  function entryOfSync(provider: Provider): TeamProviderEntry | undefined {
    const connection = defaultConnection(
      view.sets.get(provider.name),
      view.now,
    );
    let state: ProviderState;
    if (connection.state === "active") state = "connected";
    else if (connection.state === "multiple") {
      const live = teamConnections(view.sets.get(provider.name), view.now);
      state = live.some((one) => one.state === "active")
        ? "connected"
        : "stopped";
    } else if (connection.state === "needs_authorization") state = "stopped";
    else {
      const meta = providerDiscoveryMeta(provider);
      if (meta.allAnonymous) state = "free";
      else if (
        services.offers !== undefined &&
        meta.meteredNeedingOps.length > 0
      )
        return undefined;
      else state = meta.hasFreeOps ? "free" : "not_connected";
    }
    const custom = view.custom.has(provider.name);
    const registration = view.registrations.get(provider.name);
    return {
      provider,
      custom,
      kind: custom ? "app" : (provider.meta?.kind ?? "app"),
      connection:
        connection.state === "not_needed" || connection.state === "multiple"
          ? { state: "none" }
          : connection,
      state,
      ...(registration === undefined ? {} : { registration }),
    };
  }

  async function entryOf(provider: Provider): Promise<TeamProviderEntry> {
    const sync = entryOfSync(provider);
    if (sync !== undefined) return sync;
    const connection = defaultConnection(
      view.sets.get(provider.name),
      view.now,
    );
    const meta = providerDiscoveryMeta(provider);
    // A provider with free public operations (e.g. market data on Binance/OKX/Polymarket/DefiLlama)
    // can already be called without connecting an account, unless a deployment account covers paid ones.
    let state: ProviderState = meta.hasFreeOps ? "free" : "not_connected";
    if (!(await view.billsConnection(provider.name))) {
      for (let i = 0; i < meta.meteredNeedingOps.length; i++) {
        if (await view.offered(meta.meteredNeedingOps[i] as Operation)) {
          state = "deployment";
          break;
        }
      }
    }
    const custom = view.custom.has(provider.name);
    const registration = view.registrations.get(provider.name);
    return {
      provider,
      custom,
      kind: custom ? "app" : (provider.meta?.kind ?? "app"),
      connection:
        connection.state === "not_needed" || connection.state === "multiple"
          ? { state: "none" }
          : connection,
      state,
      ...(registration === undefined ? {} : { registration }),
    };
  }

  return { providers: view.providers, view, entryOf, entryOfSync };
}

export async function listProviders(
  services: DiscoveryServices,
  teamId: string,
): Promise<TeamProviderEntry[]> {
  const team = await teamProviders(services, teamId);
  if (services.offers === undefined) {
    return team.providers.map((p) => team.entryOfSync(p) as TeamProviderEntry);
  }
  return Promise.all(team.providers.map(team.entryOf));
}

export async function findProvider(
  services: DiscoveryServices,
  teamId: string,
  name: string,
): Promise<
  | {
      readonly provider: TeamProviderEntry;
      readonly operations: readonly Operation[];
    }
  | undefined
> {
  const team = await teamProviders(services, teamId);
  const provider = team.view.providersByName.get(name);
  if (provider === undefined) return undefined;
  return {
    provider: await team.entryOf(provider),
    operations: await team.view.callableOperations(provider),
  };
}

export async function findOperation(
  services: DiscoveryServices,
  teamId: string,
  provider: string,
  operation: string,
): Promise<Operation | undefined> {
  const view = await teamsView(services, teamId);
  const owner = view.providersByName.get(provider);
  if (owner === undefined) return undefined;
  return (await view.callableOperations(owner)).find(
    (one) => one.name === operation,
  );
}
