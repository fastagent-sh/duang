import type { Operation, Provider } from "@duang-ai/engine/definition";
import { type ProviderSet, scopesOverlap } from "@duang-ai/engine/match";
import { customProvider } from "./custom/provider";
import type { CustomProviderStore } from "./custom/registry";
import type { ProviderDirectory, ResolvedProvider } from "./directory";

/**
 * What a team's calls can name: the catalog's providers and the team's own. A name that is both
 * is nobody's: the credential service would have to guess whose address a secret goes to, and a
 * wrong guess sends a team's key to a host it never named. Registration refuses catalog names, so
 * this only happens if the catalog later gains the name of a provider a team already registered,
 * and the team has to register again under another name.
 */
interface CatalogDirectoryCache {
  readonly byName: ReadonlyMap<string, Provider>;
  readonly sortedResolved: readonly ResolvedProvider[];
}

const catalogDirectoryCache = new WeakMap<
  readonly Provider[],
  CatalogDirectoryCache
>();

function catalogCacheOf(catalog: readonly Provider[]): CatalogDirectoryCache {
  let cached = catalogDirectoryCache.get(catalog);
  if (cached !== undefined) return cached;
  const byName = new Map<string, Provider>(
    catalog.map((provider) => [provider.name, provider]),
  );
  const sortedResolved: readonly ResolvedProvider[] = Object.freeze(
    [...catalog]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((provider) => ({ provider, source: "catalog" as const })),
  );
  cached = { byName, sortedResolved };
  catalogDirectoryCache.set(catalog, cached);
  return cached;
}

export function providerDirectory(
  catalog: readonly Provider[],
  store: CustomProviderStore,
): ProviderDirectory {
  const { byName: catalogByName, sortedResolved: sortedCatalogResolved } =
    catalogCacheOf(catalog);
  return {
    async find(teamId, name) {
      const own = (await store.list(teamId)).find(
        (stored) => stored.input.name === name,
      );
      const shared = catalogByName.get(name);
      if (own !== undefined && shared !== undefined) return undefined;
      if (own !== undefined)
        return {
          provider: customProvider(own.input),
          source: "custom",
          registration: own,
        };
      return shared && { provider: shared, source: "catalog" };
    },
    async list(teamId) {
      const storedList = await store.list(teamId);
      if (storedList.length === 0) return sortedCatalogResolved;
      const storedByName = new Map(
        storedList.map((stored) => [stored.input.name, stored]),
      );
      const own = [...storedByName.values()].map((stored) =>
        customProvider(stored.input),
      );
      const taken = new Set(own.map((provider) => provider.name));
      // A name that is both is nobody's, as for `find`.
      const shared = catalog.filter((provider) => !taken.has(provider.name));
      return [
        ...own.filter((provider) => !catalogByName.has(provider.name)),
        ...shared,
      ]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((provider) => {
          const registration = storedByName.get(provider.name);
          return registration !== undefined
            ? { provider, source: "custom", registration }
            : { provider, source: "catalog" };
        });
    },
  };
}

const nativeProviderCache = new WeakMap<
  readonly ResolvedProvider[],
  ProviderSet
>();

/**
 * What a native request's address can be matched against: the providers the credential service
 * would send for. A team's provider whose address overlaps another's is left out, so that an
 * address never belongs to two providers; registration refuses that, and it can only happen if
 * the catalog later takes an address a team registered.
 */
export function nativeProviders(
  resolved: readonly ResolvedProvider[],
): ProviderSet {
  const cached = nativeProviderCache.get(resolved);
  if (cached !== undefined) return cached;
  const hasCustom = resolved.some((one) => one.source === "custom");
  let kept: readonly Provider[];
  if (!hasCustom) {
    kept = Object.freeze(resolved.map((one) => one.provider));
  } else {
    const all = resolved.map((one) => one.provider);
    kept = Object.freeze(
      resolved
        .filter(
          ({ provider, source }) =>
            source === "catalog" ||
            !all.some(
              (other) =>
                other !== provider &&
                other.hosts.some((host) =>
                  provider.hosts.some((own) => scopesOverlap(host, own)),
                ),
            ),
        )
        .map((one) => one.provider),
    );
  }
  const operations = new Map<string, Operation>();
  for (let i = 0; i < kept.length; i++) {
    const ops = (kept[i] as Provider).operations;
    for (let j = 0; j < ops.length; j++) {
      const op = ops[j] as Operation;
      operations.set(op.key, op);
    }
  }
  const set: ProviderSet = {
    providers: kept,
    operation: (id) => operations.get(id),
  };
  if (Object.isFrozen(resolved)) nativeProviderCache.set(resolved, set);
  return set;
}
