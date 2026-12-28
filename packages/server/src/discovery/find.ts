import { isAnonymous } from "@duang-ai/engine/credential-need";
import {
  type Capability,
  type Operation,
  type Provider,
  TOPICS,
  type Topic,
} from "@duang-ai/engine/definition";
import type { Quantities } from "@duang-ai/engine/metering";
import type { MicroUsd } from "@duang-ai/engine/money";
import type { ConnectionSet } from "../connections/connection";
import type { ConnectionStore } from "../connections/store";
import {
  type CapabilityOrder,
  inCapabilityOrder,
} from "../lib/capability-order";
import type { ListedCustomProvider } from "../providers/custom/registry";
import type {
  ProviderDirectory,
  ResolvedProvider,
} from "../providers/directory";
import { defaultConnection } from "./connections";
import type { ProviderHealth } from "./health";

export interface DiscoveryServices {
  readonly providers: ProviderDirectory;
  readonly connections: ConnectionStore;
  /** The capabilities a call can name, whether or not any provider serves them. */
  readonly capabilities: readonly Capability[];
  /** The order a capability asks the providers that serve it; the order of the providers when it is not given. */
  readonly capabilityOrder?: CapabilityOrder;
  /** Signs the cursors this deployment gives out, and opens only those. */
  readonly cursorKey: CryptoKey;
  /**
   * The most one answer of discovery lists at one level, in tokens; what MCP clients pass to the
   * model whole when it is not given.
   */
  readonly tokenBudget?: number;
  readonly now?: () => number;
  /**
   * Whether the deployment serves an operation for the team with its own account, when it has an
   * account of its own to serve any with; a deployment without one serves none.
   */
  readonly offers?: (given: {
    readonly teamId: string;
    readonly provider: string;
    readonly operation: string;
  }) => Promise<boolean>;
  /** Whether calls through a team's connection to `provider` bill the deployment's OAuth app. */
  readonly billsConnection?: (given: {
    readonly teamId: string;
    readonly provider: string;
  }) => boolean | Promise<boolean>;
  /** What the deployment charges for what a call to an operation it offers can use at most. */
  readonly price?: (given: {
    readonly teamId: string;
    readonly provider: string;
    readonly operation: string;
    readonly bounds: Quantities;
  }) => Promise<MicroUsd>;
  /** How a provider and its operations have served the deployment's calls; healthy when not given. */
  readonly health?: (provider: string) => Promise<ProviderHealth>;
  /**
   * The team that asks, as a person who is acting for it would want to be told: its name, and its
   * balance where the deployment keeps one. Not given when the deployment has nothing to say.
   */
  readonly team?: (teamId: string) => Promise<TeamFacts | undefined>;
}

export interface TeamFacts {
  readonly name: string;
  readonly balance?: MicroUsd;
}

/** Groups operations by `meta.group`, or returns `undefined` when any operation is ungrouped or list is empty. */
export function groupsOf(
  operations: readonly Operation[],
): ReadonlyMap<string, readonly Operation[]> | undefined {
  if (operations.length === 0) return undefined;
  const groups = new Map<string, Operation[]>();
  for (let i = 0; i < operations.length; i++) {
    const op = operations[i] as Operation;
    const group = op.meta.group;
    if (group === undefined) return undefined;
    let list = groups.get(group);
    if (list === undefined) {
      list = [];
      groups.set(group, list);
    }
    list.push(op);
  }
  return groups;
}

/** Static discovery metadata computed once per provider definition. */
export interface ProviderDiscoveryMeta {
  /** Whether every operation of the provider can run without a credential. */
  readonly allAnonymous: boolean;
  /** Whether at least one operation of the provider can run without a credential. */
  readonly hasFreeOps: boolean;
  /** Non-anonymous operations that are metered (the only ones `services.offers` can cover). */
  readonly meteredNeedingOps: readonly Operation[];
  /** Operations that serve a capability. */
  readonly capabilityOps: readonly Operation[];
  /** Operations grouped by `meta.group`, or `undefined` when ungrouped. */
  readonly groups: ReadonlyMap<string, readonly Operation[]> | undefined;
}

const providerMetaCache = new WeakMap<Provider, ProviderDiscoveryMeta>();

export function providerDiscoveryMeta(
  provider: Provider,
): ProviderDiscoveryMeta {
  let cached = providerMetaCache.get(provider);
  if (cached !== undefined) return cached;
  let needingCount = 0;
  const meteredNeedingOps: Operation[] = [];
  const capabilityOps: Operation[] = [];
  let groups: Map<string, Operation[]> | undefined = new Map();
  for (let i = 0; i < provider.operations.length; i++) {
    const op = provider.operations[i] as Operation;
    if (!isAnonymous(provider, op)) {
      needingCount++;
      if (op.usage !== undefined) meteredNeedingOps.push(op);
    }
    if (op.capability !== undefined) capabilityOps.push(op);
    if (groups !== undefined) {
      const group = op.meta.group;
      if (group === undefined) {
        groups = undefined;
      } else {
        let list = groups.get(group);
        if (list === undefined) {
          list = [];
          groups.set(group, list);
        }
        list.push(op);
      }
    }
  }
  cached = {
    allAnonymous: needingCount === 0,
    hasFreeOps: needingCount < provider.operations.length,
    meteredNeedingOps,
    capabilityOps,
    groups: groups === undefined || groups.size === 0 ? undefined : groups,
  };
  providerMetaCache.set(provider, cached);
  return cached;
}

export interface OperationsAtAddress {
  readonly provider: Provider;
  readonly operations: readonly Operation[];
}

interface ListedProvidersIndex {
  readonly providers: readonly Provider[];
  readonly providersByName: ReadonlyMap<string, Provider>;
  readonly custom: ReadonlySet<string>;
  readonly registrations: ReadonlyMap<string, ListedCustomProvider>;
  readonly operationsByCapability: ReadonlyMap<string, readonly Operation[]>;
  readonly providersByTopic: ReadonlyMap<Topic, readonly Provider[]>;
  readonly operationById: (id: string) => OperationsAtAddress | undefined;
}

const listedIndexCache = new WeakMap<
  readonly ResolvedProvider[],
  ListedProvidersIndex
>();

function primaryFirstProviders(
  topic: Topic,
  providers: readonly Provider[],
): readonly Provider[] {
  const rank = (p: Provider) => (p.meta?.topics?.[0] === topic ? 0 : 1);
  return [...providers].sort(
    (a, b) =>
      rank(a) - rank(b) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
}

function listedIndexOf(
  listed: readonly ResolvedProvider[],
): ListedProvidersIndex {
  const cached = listedIndexCache.get(listed);
  if (cached !== undefined) return cached;

  const providers: Provider[] = new Array(listed.length);
  const providersByName = new Map<string, Provider>();
  const custom = new Set<string>();
  const registrations = new Map<string, ListedCustomProvider>();
  const operationsByCapability = new Map<string, Operation[]>();
  const topicBuckets = new Map<Topic, Provider[]>();

  for (let i = 0; i < listed.length; i++) {
    const one = listed[i] as ResolvedProvider;
    const { provider } = one;
    providers[i] = provider;
    if (!providersByName.has(provider.name))
      providersByName.set(provider.name, provider);
    if (one.source === "custom") custom.add(provider.name);
    else if (provider.meta?.topics !== undefined) {
      for (const topic of provider.meta.topics) {
        let bucket = topicBuckets.get(topic);
        if (bucket === undefined) {
          bucket = [];
          topicBuckets.set(topic, bucket);
        }
        bucket.push(provider);
      }
    }
    if (one.registration !== undefined)
      registrations.set(provider.name, one.registration);
    const { capabilityOps } = providerDiscoveryMeta(provider);
    for (let j = 0; j < capabilityOps.length; j++) {
      const op = capabilityOps[j] as Operation;
      const capName = op.capability?.name;
      if (capName === undefined) continue;
      let grouped = operationsByCapability.get(capName);
      if (grouped === undefined) {
        grouped = [];
        operationsByCapability.set(capName, grouped);
      }
      grouped.push(op);
    }
  }

  const providersByTopic = new Map<Topic, readonly Provider[]>();
  for (const topic of TOPICS) {
    const bucket = topicBuckets.get(topic);
    if (bucket !== undefined && bucket.length > 0) {
      providersByTopic.set(topic, primaryFirstProviders(topic, bucket));
    }
  }

  let byId: Map<string, OperationsAtAddress> | undefined;
  const operationById = (id: string): OperationsAtAddress | undefined => {
    if (byId === undefined) {
      byId = new Map();
      for (let i = 0; i < providers.length; i++) {
        const provider = providers[i] as Provider;
        const ops = provider.operations;
        for (let j = 0; j < ops.length; j++) {
          const op = ops[j] as Operation;
          const existing = byId.get(op.id);
          if (existing === undefined) {
            byId.set(op.id, { provider, operations: [op] });
          } else if (existing.provider === provider) {
            (existing.operations as Operation[]).push(op);
          }
        }
      }
    }
    return byId.get(id);
  };

  const index: ListedProvidersIndex = {
    providers,
    providersByName,
    custom,
    registrations,
    operationsByCapability,
    providersByTopic,
    operationById,
  };
  if (Object.isFrozen(listed)) listedIndexCache.set(listed, index);
  return index;
}

export interface CapabilityIndex {
  readonly byName: ReadonlyMap<string, Capability>;
  readonly byTopic: ReadonlyMap<Topic, readonly Capability[]>;
}

const capabilityIndexCache = new WeakMap<
  readonly Capability[],
  CapabilityIndex
>();

export function capabilityIndexOf(
  capabilities: readonly Capability[],
): CapabilityIndex {
  let cached = capabilityIndexCache.get(capabilities);
  if (cached !== undefined) return cached;
  const byName = new Map<string, Capability>();
  const topicBuckets = new Map<Topic, Capability[]>();
  for (let i = 0; i < capabilities.length; i++) {
    const cap = capabilities[i] as Capability;
    if (!byName.has(cap.name)) byName.set(cap.name, cap);
    for (const topic of cap.meta.topics) {
      let bucket = topicBuckets.get(topic);
      if (bucket === undefined) {
        bucket = [];
        topicBuckets.set(topic, bucket);
      }
      bucket.push(cap);
    }
  }
  const byTopic = new Map<Topic, readonly Capability[]>();
  for (const topic of TOPICS) {
    const bucket = topicBuckets.get(topic);
    if (bucket !== undefined && bucket.length > 0) {
      const rank = (c: Capability) => (c.meta.topics[0] === topic ? 0 : 1);
      byTopic.set(
        topic,
        [...bucket].sort(
          (a, b) =>
            rank(a) - rank(b) ||
            (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
        ),
      );
    }
  }
  cached = { byName, byTopic };
  capabilityIndexCache.set(capabilities, cached);
  return cached;
}

const EMPTY_PROVIDERS: readonly Provider[] = Object.freeze([]);
const EMPTY_OPERATIONS: readonly Operation[] = Object.freeze([]);

/** The providers the team can call and its connections to them, read once for a request. */
export async function teamsView(services: DiscoveryServices, teamId: string) {
  const now = (services.now ?? Date.now)();
  const [listed, connectionSets] = await Promise.all([
    services.providers.list(teamId),
    services.connections.list(teamId),
  ]);
  const index = listedIndexOf(listed);
  const sets = new Map<string, ConnectionSet>(
    connectionSets.map((set) => [set.provider, set]),
  );
  const offerMemo = new Map<string, Promise<boolean>>();
  const offered = (operation: Operation): Promise<boolean> => {
    if (operation.usage === undefined || services.offers === undefined)
      return Promise.resolve(false);
    let pending = offerMemo.get(operation.key);
    if (pending === undefined) {
      pending = services.offers({
        teamId,
        provider: operation.provider,
        operation: operation.key,
      });
      offerMemo.set(operation.key, pending);
    }
    return pending;
  };
  const billedMemo = new Map<string, Promise<boolean>>();
  const billsConnection = (provider: string): Promise<boolean> => {
    const check = services.billsConnection;
    if (check === undefined) return Promise.resolve(false);
    let pending = billedMemo.get(provider);
    if (pending === undefined) {
      pending = Promise.resolve(check({ teamId, provider })).then(Boolean);
      billedMemo.set(provider, pending);
    }
    return pending;
  };
  const callableMemo = new Map<string, Promise<readonly Operation[]>>();
  const callableOperations = (
    provider: Provider,
  ): Promise<readonly Operation[]> => {
    let pending = callableMemo.get(provider.name);
    if (pending === undefined) {
      pending = (async () => {
        if (!(await billsConnection(provider.name))) return provider.operations;
        const allowed = await Promise.all(
          provider.operations.map(async (op) =>
            (await offered(op)) ? op : undefined,
          ),
        );
        return allowed.filter((op): op is Operation => op !== undefined);
      })();
      callableMemo.set(provider.name, pending);
    }
    return pending;
  };
  return {
    now,
    providers: index.providers,
    providersByName: index.providersByName,
    /** The team's own providers, which it registered, by name. */
    custom: index.custom,
    registrations: index.registrations,
    sets,
    /** What a call to the operation would use, given what the team has connected. */
    connectionToOperation: (operation: Operation) => {
      const owner = index.providersByName.get(operation.provider);
      return defaultConnection(
        sets.get(operation.provider),
        now,
        owner !== undefined && isAnonymous(owner, operation),
      );
    },
    /** The operations of the team's providers that serve the capability, in the order a call asks them. */
    serving: (capability: string): readonly Operation[] => {
      const ops = index.operationsByCapability.get(capability);
      if (ops === undefined || ops.length === 0) return EMPTY_OPERATIONS;
      return services.capabilityOrder === undefined
        ? ops
        : inCapabilityOrder(services.capabilityOrder, capability, ops);
    },
    /** O(1) lookup of all operations sharing an address id. */
    operationById: index.operationById,
    /** Pre-sorted catalog providers under a topic. */
    providersInTopic: (topic: Topic): readonly Provider[] =>
      index.providersByTopic.get(topic) ?? EMPTY_PROVIDERS,
    /** Memoized `services.offers` check for the lifetime of this request view. */
    offered,
    /** Memoized `services.billsConnection` check for the lifetime of this request view. */
    billsConnection,
    /** Operations of `provider` that this deployment allows the team to call (hides unpriced operations on billed OAuth providers). */
    callableOperations,
  };
}

export type TeamsView = Awaited<ReturnType<typeof teamsView>>;
