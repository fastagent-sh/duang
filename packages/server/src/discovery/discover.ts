import type {
  DiscoverGroup,
  DiscoverMap,
  DiscoverProvider,
  DiscoverResult,
  DiscoverTopic,
  MapCapability,
  MapGroup,
  MapOperation,
  MapProvider,
  MapTopic,
} from "@duang-ai/api";
import {
  type Operation,
  type Provider,
  TOPICS,
  type Topic,
} from "@duang-ai/engine/definition";
import { formatUsd, type MicroUsd } from "@duang-ai/engine/money";
import { closestIds } from "../lib/closest";
import { openCursor, sealCursor } from "../lib/cursor";
import { CLIENT_RESULT_TOKENS, tokensOf } from "./budget";
import { listCapabilities } from "./capabilities";
import { teamConnections } from "./connections";
import {
  capabilityIndexOf,
  type DiscoveryServices,
  groupsOf,
  providerDiscoveryMeta,
  type TeamsView,
  teamsView,
} from "./find";
import { healthOfProvider } from "./health";
import { type TeamProviderEntry, teamProviders } from "./providers";
import { serializeProviderDetail } from "./serialize";
import { TOPIC_WORDS } from "./topics";

/**
 * What `discover` is asked: one level of the catalog. Nothing is the topics; a topic is its
 * capabilities and providers; a provider is its groups, or its operations when it does not group
 * them; and a group of a provider is its operations.
 */
export interface DiscoverRequest {
  readonly topic?: Topic;
  readonly provider?: string;
  readonly group?: string;
  readonly limit: number;
  readonly cursor?: string;
}

export type Discovered =
  | { readonly kind: "found"; readonly result: DiscoverResult }
  /** There is no such provider, or no such group of it. */
  | { readonly kind: "not_found"; readonly didYouMean?: readonly string[] }
  /** The cursor is not one this team was given for this page, or was changed. */
  | { readonly kind: "invalid_cursor" };

/** About how long the cursor of a page is, which a page that has a next one leaves room for. */
const CURSOR_TOKENS = tokensOf("x".repeat(200));

/**
 * One level of what the team can get (§12). The level asked for is always given whole, and the
 * level below it with it when all of that fits one answer, except at the root, whose topics give
 * what is under them by name, and under a topic, whose providers are never given with their groups
 * or operations; otherwise each says how many it has below it, which is then asked for. What can
 * be called says whether it can be called now. The levels are the catalog's, and only whether the
 * one below comes along depends on how much there is. A list of operations, which have nothing
 * below them, is given a page at a time.
 */
export async function discover(
  services: DiscoveryServices,
  teamId: string,
  request: DiscoverRequest,
): Promise<Discovered> {
  const budget = services.tokenBudget ?? CLIENT_RESULT_TOKENS;
  const view = await teamsView(services, teamId);
  const team = await teamProviders(services, teamId, view);

  if (request.provider === undefined) {
    if (request.topic !== undefined) {
      return {
        kind: "found",
        result: await topicViewOnly(
          services,
          teamId,
          view,
          team,
          request.topic,
        ),
      };
    }
    const [map, facts] = await Promise.all([
      mapOf(services, teamId, view, team),
      services.team?.(teamId),
    ]);
    return {
      kind: "found",
      result: rootView(
        services,
        view,
        map,
        budget,
        facts === undefined ? undefined : { id: teamId, ...facts },
      ),
    };
  }

  const provider = view.providersByName.get(request.provider);
  if (provider === undefined) {
    const byTopic = topicsMatchingWord(request.provider);
    const byEdit = closestIds(request.provider, [
      ...view.providers.map((one) => one.name),
      ...TOPICS,
    ]);
    const near = [...new Set([...byTopic, ...byEdit])].slice(0, 5);
    return {
      kind: "not_found",
      ...(near.length === 0 ? {} : { didYouMean: near }),
    };
  }
  const billed = await view.billsConnection(provider.name);
  const visibleOperations = billed
    ? await view.callableOperations(provider)
    : provider.operations;
  const groups = billed
    ? groupsOf(visibleOperations)
    : providerDiscoveryMeta(provider).groups;
  const detailOf = async () =>
    serializeProviderDetail(
      provider,
      await team.entryOf(provider),
      teamConnections(view.sets.get(provider.name), view.now),
      (await healthOfProvider(services.health, provider.name)).provider,
    );

  // A provider that groups its operations is its groups, and one that does not its operations.
  if (request.group === undefined && groups !== undefined) {
    const detail = await detailOf();
    const grouped = billed
      ? buildGroupsSummary(groups)
      : cachedGroupsOf(provider, groups);
    const wholeTokens = Math.ceil(
      (JSON.stringify(detail).length + grouped.belowLen + 23) / 4,
    );
    return {
      kind: "found",
      result:
        wholeTokens <= budget
          ? { provider: detail, groups: grouped.below }
          : { provider: detail, groups: grouped.summary },
    };
  }

  const resolvedGroup =
    request.group === undefined || groups === undefined
      ? request.group
      : resolveGroupName(request.group, groups);
  const operations =
    resolvedGroup === undefined
      ? visibleOperations
      : groups?.get(resolvedGroup);
  if (operations === undefined) {
    const near =
      request.group === undefined || groups === undefined
        ? []
        : closestGroups(request.group, groups.keys());
    return {
      kind: "not_found",
      ...(near.length === 0 ? {} : { didYouMean: near }),
    };
  }
  const binding = [
    "discover",
    teamId,
    JSON.stringify([provider.name, resolvedGroup ?? null]),
  ];
  let offset = 0;
  if (request.cursor !== undefined) {
    const opened = await openCursor(
      services.cursorKey,
      request.cursor,
      binding,
    );
    const given = opened.kind === "valid" ? opened.set.offset : undefined;
    if (typeof given !== "number" || !Number.isSafeInteger(given) || given < 0)
      return { kind: "invalid_cursor" };
    offset = given;
  }
  const head =
    resolvedGroup === undefined
      ? { provider: await detailOf() }
      : {
          provider: {
            name: provider.name,
            title: provider.meta?.title ?? provider.name,
          },
          group: resolvedGroup,
        };
  const page = await pageOf(operations, {
    offset,
    limit: request.limit,
    budget: budget - tokensOf({ ...head, operations: [], next: null }),
    cursor: (next) => sealCursor(services.cursorKey, binding, { offset: next }),
  });
  const result: DiscoverProvider | DiscoverGroup = { ...head, ...page };
  return { kind: "found", result };
}

/** Resolves an exact group name, or a unique case-insensitive match in catalog casing. */
function resolveGroupName(
  wanted: string,
  groups: ReadonlyMap<string, readonly Operation[]>,
): string {
  if (groups.has(wanted)) return wanted;
  const lower = wanted.toLowerCase();
  const matches = [...groups.keys()].filter(
    (name) => name.toLowerCase() === lower,
  );
  return matches.length === 1 && matches[0] !== undefined ? matches[0] : wanted;
}

/**
 * Topics whose title or summary names the caller's word (for example `sales`, `companies`,
 * `reddit`, or `x`), so a caller guessing by domain or platform name is pointed to the right topic
 * even when its short id (`gtm`, `social`) is edit-distant.
 */
function topicsMatchingWord(wanted: string): Topic[] {
  const token = wanted.trim().toLowerCase();
  if (token.length === 0 || !/^[a-z0-9-]+$/.test(token)) return [];
  const forms = new Set([token]);
  if (token.endsWith("ies") && token.length > 4)
    forms.add(`${token.slice(0, -3)}y`);
  else if (token.endsWith("s") && token.length > 3)
    forms.add(token.slice(0, -1));
  else if (token.endsWith("y") && token.length > 2)
    forms.add(`${token.slice(0, -1)}ies`);
  if (token.length > 2) forms.add(`${token}s`);

  const inTitle: Topic[] = [];
  const inSummary: Topic[] = [];
  for (const topic of TOPICS) {
    const words = TOPIC_WORDS[topic];
    if (containsWord(words.title, forms)) inTitle.push(topic);
    else if (containsWord(words.summary, forms)) inSummary.push(topic);
  }
  return [...inTitle, ...inSummary];
}

function containsWord(text: string, forms: ReadonlySet<string>): boolean {
  const words = text.toLowerCase().match(/[a-z0-9]+/g);
  return words?.some((word) => forms.has(word)) ?? false;
}

/** Group names matching case-insensitively or by small edit distance, returned in their catalog casing. */
function closestGroups(wanted: string, names: Iterable<string>): string[] {
  const byLower = new Map<string, string>();
  for (const name of names) {
    const lower = name.toLowerCase();
    if (!byLower.has(lower)) byLower.set(lower, name);
  }
  const lowerWanted = wanted.toLowerCase();
  const exact = byLower.get(lowerWanted);
  if (exact !== undefined) return [exact];
  return closestIds(lowerWanted, byLower.keys()).flatMap((key) => {
    const name = byLower.get(key);
    return name === undefined ? [] : [name];
  });
}

/** A page of operations, cut to what fits one answer, with the cursor of the page after it. */
async function pageOf(
  all: readonly Operation[],
  page: {
    readonly offset: number;
    readonly limit: number;
    readonly budget: number;
    readonly cursor: (offset: number) => Promise<string>;
  },
): Promise<{ operations: MapOperation[]; next: string | null }> {
  const operations: MapOperation[] = [];
  let room = page.budget;
  const endBound = Math.min(all.length, page.offset + page.limit);
  for (let i = page.offset; i < endBound; i++) {
    const operation = mapOperation(all[i] as Operation);
    const opTokens = tokensOf(operation);
    // What is taken that is not the last leaves room for the cursor of the page that follows.
    const size = opTokens + (i + 1 < all.length ? CURSOR_TOKENS : 0);
    // One that is longer than a page is given alone: an answer with nothing in it cannot go on.
    if (operations.length > 0 && size > room) break;
    room -= opTokens;
    operations.push(operation);
  }
  const end = page.offset + operations.length;
  return {
    operations,
    next: end < all.length ? await page.cursor(end) : null,
  };
}

/** What the levels of the catalog are made of, for the team, read once for a request. */
interface CatalogMap {
  /** Served capabilities by id, with whether a call to one can be served now. */
  readonly capabilitiesById: ReadonlyMap<string, MapCapability>;
  /** Each provider of the team, with what it is and whether it can be called now, by name. */
  readonly providers: ReadonlyMap<string, TeamProviderEntry>;
}

function toMapCapability(one: {
  readonly capability: {
    readonly name: string;
    readonly meta: { readonly title: string; readonly summary: string };
  };
  readonly state: MapCapability["state"];
  readonly serving: readonly { readonly operation: Operation }[];
}): MapCapability {
  const seen = new Set<string>();
  const providers: string[] = [];
  for (let i = 0; i < one.serving.length; i++) {
    const name = (one.serving[i] as { readonly operation: Operation }).operation
      .provider;
    if (!seen.has(name)) {
      seen.add(name);
      providers.push(name);
    }
  }
  return {
    id: one.capability.name,
    title: one.capability.meta.title,
    summary: one.capability.meta.summary,
    state: one.state,
    // In the order a call asks them.
    providers,
  };
}

async function resolveProviderEntries(
  services: DiscoveryServices,
  providers: readonly Provider[],
  team: Awaited<ReturnType<typeof teamProviders>>,
): Promise<TeamProviderEntry[]> {
  if (services.offers === undefined) {
    return providers.map((p) => team.entryOfSync(p) as TeamProviderEntry);
  }
  return Promise.all(providers.map(team.entryOf));
}

async function mapOf(
  services: DiscoveryServices,
  teamId: string,
  view: TeamsView,
  team: Awaited<ReturnType<typeof teamProviders>>,
): Promise<CatalogMap> {
  // A capability nobody serves is not offered, since a call to it could only be refused.
  const [capabilities, providers] = await Promise.all([
    listCapabilities(services, teamId, view),
    resolveProviderEntries(services, view.providers, team),
  ]);
  const capabilitiesById = new Map<string, MapCapability>();
  for (let i = 0; i < capabilities.length; i++) {
    const one = capabilities[i] as (typeof capabilities)[number];
    capabilitiesById.set(one.capability.name, toMapCapability(one));
  }
  const providersMap = new Map<string, TeamProviderEntry>();
  for (let i = 0; i < providers.length; i++) {
    const one = providers[i] as TeamProviderEntry;
    providersMap.set(one.provider.name, one);
  }
  return { capabilitiesById, providers: providersMap };
}

async function topicViewOnly(
  services: DiscoveryServices,
  teamId: string,
  view: TeamsView,
  team: Awaited<ReturnType<typeof teamProviders>>,
  topic: Topic,
): Promise<DiscoverTopic> {
  const topicCaps =
    capabilityIndexOf(services.capabilities).byTopic.get(topic) ?? [];
  const topicProviders = view.providersInTopic(topic);
  const [capabilities, entries] = await Promise.all([
    listCapabilities(services, teamId, view, topicCaps),
    resolveProviderEntries(services, topicProviders, team),
  ]);
  return {
    topic,
    ...TOPIC_WORDS[topic],
    capabilities: capabilities.map(toMapCapability),
    providers: await Promise.all(
      entries.map(async (one) =>
        mapProvider(
          view,
          one,
          false,
          (await view.billsConnection(one.provider.name))
            ? await view.callableOperations(one.provider)
            : undefined,
        ),
      ),
    ),
  };
}

function mapOperation(operation: Operation): MapOperation {
  return {
    id: operation.id,
    method: operation.request.method,
    summary: operation.meta.summary,
    effect: operation.effect,
  };
}

const providerGroupsCache = new WeakMap<
  Provider,
  {
    readonly summary: MapGroup[];
    readonly below: MapGroup[];
    readonly belowLen: number;
  }
>();

function buildGroupsSummary(groups: ReadonlyMap<string, readonly Operation[]>) {
  const summary = groupList(groups, false);
  const below = groupList(groups, true);
  return { summary, below, belowLen: JSON.stringify(below).length };
}

function cachedGroupsOf(
  provider: Provider,
  groups: ReadonlyMap<string, readonly Operation[]>,
) {
  let cached = providerGroupsCache.get(provider);
  if (cached !== undefined) return cached;
  cached = buildGroupsSummary(groups);
  if (Object.isFrozen(provider)) providerGroupsCache.set(provider, cached);
  return cached;
}

function groupList(
  groups: ReadonlyMap<string, readonly Operation[]>,
  below: boolean,
): MapGroup[] {
  return [...groups].map(([name, operations]) =>
    below
      ? { name, operations: operations.map(mapOperation) }
      : { name, operation_count: operations.length },
  );
}

/** A provider, with what is below it, or how many there are of that. */
function mapProvider(
  view: TeamsView,
  { provider, kind, state }: TeamProviderEntry,
  below: boolean,
  visibleOperations?: readonly Operation[],
): MapProvider {
  const accountCount = teamConnections(
    view.sets.get(provider.name),
    view.now,
  ).length;
  const ops = visibleOperations ?? provider.operations;
  const groups =
    visibleOperations === undefined
      ? providerDiscoveryMeta(provider).groups
      : groupsOf(ops);
  return {
    name: provider.name,
    title: provider.meta?.title ?? provider.name,
    ...(provider.meta?.summary === undefined
      ? {}
      : { summary: provider.meta.summary }),
    kind,
    state,
    ...(accountCount === 0 ? {} : { account_count: accountCount }),
    ...(groups === undefined
      ? below
        ? { operations: ops.map(mapOperation) }
        : { operation_count: ops.length }
      : below
        ? { groups: groupList(groups, false) }
        : { group_count: groups.size }),
  };
}

/** What the map read of a provider of the team, which it read of every one. */
function entryIn(map: CatalogMap, provider: Provider): TeamProviderEntry {
  const entry = map.providers.get(provider.name);
  if (entry === undefined)
    throw new Error(`The map has no entry for ${provider.name}`);
  return entry;
}

/**
 * The topics that have something under them, each with what it is and what is under it by name,
 * and the team's own providers, which are under none. What is under a topic comes with its title
 * and whether it can be used now, which is what a choice among them is made by, and without its
 * summary, which its topic gives: when even that would not fit one answer, each topic says how
 * many it has instead.
 */
function rootView(
  services: DiscoveryServices,
  view: TeamsView,
  map: CatalogMap,
  budget: number,
  who?: {
    readonly id: string;
    readonly name: string;
    readonly balance?: MicroUsd;
  },
): DiscoverMap {
  const capByTopic = capabilityIndexOf(services.capabilities).byTopic;
  const topics: {
    readonly topic: Topic;
    readonly capabilities: readonly MapCapability[];
    readonly providers: readonly TeamProviderEntry[];
  }[] = [];
  for (const topic of TOPICS) {
    const rawCaps = capByTopic.get(topic);
    const capabilities: MapCapability[] = [];
    if (rawCaps !== undefined) {
      for (let i = 0; i < rawCaps.length; i++) {
        const entry = map.capabilitiesById.get(
          (rawCaps[i] as (typeof rawCaps)[number]).name,
        );
        if (entry !== undefined) capabilities.push(entry);
      }
    }
    const rawProvs = view.providersInTopic(topic);
    const providers: TeamProviderEntry[] = new Array(rawProvs.length);
    for (let i = 0; i < rawProvs.length; i++) {
      providers[i] = entryIn(map, rawProvs[i] as Provider);
    }
    if (capabilities.length > 0 || providers.length > 0) {
      topics.push({ topic, capabilities, providers });
    }
  }
  const custom: MapProvider[] = [];
  if (view.custom.size > 0) {
    for (const one of view.providers) {
      if (view.custom.has(one.name)) {
        custom.push(mapProvider(view, entryIn(map, one), false));
      }
    }
  }
  const build = (named: boolean): DiscoverMap => ({
    ...(who === undefined
      ? {}
      : {
          team: {
            id: who.id,
            name: who.name,
            ...(who.balance === undefined
              ? {}
              : { balance_usd: formatUsd(who.balance) }),
          },
        }),
    topics: topics.map(
      ({ topic, capabilities, providers }): MapTopic => ({
        topic,
        ...TOPIC_WORDS[topic],
        ...(named
          ? {
              capabilities: capabilities.map(({ id, title, state }) => ({
                id,
                title,
                state,
              })),
              providers: providers.map(({ provider, kind, state }) => ({
                name: provider.name,
                title: provider.meta?.title ?? provider.name,
                kind,
                state,
              })),
            }
          : {
              capability_count: capabilities.length,
              provider_count: providers.length,
            }),
      }),
    ),
    ...(custom.length === 0 ? {} : { custom_providers: custom }),
  });
  const named = build(true);
  return tokensOf(named) <= budget ? named : build(false);
}
