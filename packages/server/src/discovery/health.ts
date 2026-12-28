import type { Health } from "@duang-ai/api";

/**
 * How a provider has served this deployment's calls, from the attempts made of it. A provider is
 * healthy until it is seen to fail: little or no traffic says nothing against it, and how much
 * traffic there was is never told. Which attempts count against a provider is the calls' to say
 * (`calls/provider-observations.ts`).
 */

/** How far back an attempt counts. */
export const HEALTH_LOOKBACK_MS = 60 * 60 * 1000;
/** The latest attempts of an operation, or of a provider, that its health is told from. */
export const HEALTH_WINDOW = 20;
/** The latest attempts that, all failed by the provider, are an outage. */
export const OUTAGE_AFTER = 3;
/** More than this share of the window failed by the provider is degraded... */
export const DEGRADED_SHARE = 0.3;
/** ...when it is at least this many, so that one failure among few attempts is not. */
export const DEGRADED_AT_LEAST = 2;
/** How long one instance keeps what it read of a provider before reading it again. */
export const HEALTH_TTL_MS = 60 * 1000;
/** The most attempts of one provider read at a time, the latest first. */
export const HEALTH_READ_LIMIT = 200;

const HEALTHY: Health = { state: "healthy" };

/** What one attempt said of its provider: whether the provider answered it or failed it. */
export type Observed = "answered" | "failed";

/**
 * One attempt of a provider that says something of it: of which operation, and how it went. An
 * attempt that says nothing of its provider (one duang or the caller failed) is not one.
 */
export interface Observation {
  readonly operation: string;
  readonly observed: Observed;
}

/** The health of what the attempts, the latest first, were made of. */
export function healthOf(observed: readonly Observed[]): Health {
  const window = observed.slice(0, HEALTH_WINDOW);
  const latest = window.slice(0, OUTAGE_AFTER);
  if (latest.length === OUTAGE_AFTER && latest.every((one) => one === "failed"))
    return { state: "outage" };
  const failed = window.filter((one) => one === "failed").length;
  if (failed >= DEGRADED_AT_LEAST && failed / window.length > DEGRADED_SHARE)
    return { state: "degraded" };
  return HEALTHY;
}

export interface ProviderHealth {
  readonly provider: Health;
  operation(key: string): Health;
}

/** The health of a provider and of each of its operations, from what its attempts said, the latest first. */
export function providerHealthOf(
  observations: readonly Observation[],
): ProviderHealth {
  const all: Observed[] = [];
  const byOperation = new Map<string, Observed[]>();
  for (const { operation, observed } of observations) {
    all.push(observed);
    const list = byOperation.get(operation);
    if (list === undefined) byOperation.set(operation, [observed]);
    else list.push(observed);
  }
  const operations = new Map(
    [...byOperation].map(([key, list]) => [key, healthOf(list)] as const),
  );
  return {
    provider: healthOf(all),
    operation: (key) => operations.get(key) ?? HEALTHY,
  };
}

const ALL_HEALTHY: ProviderHealth = {
  provider: HEALTHY,
  operation: () => HEALTHY,
};

/** The health of a provider, as a deployment reads it; healthy where it reads none. */
export function healthOfProvider(
  read: ((provider: string) => Promise<ProviderHealth>) | undefined,
  provider: string,
): Promise<ProviderHealth> {
  return read === undefined ? Promise.resolve(ALL_HEALTHY) : read(provider);
}

/**
 * Reads the health of a catalog provider, keeping what it read for a while so that discovery does
 * not read the calls each time. A provider not in the catalog is a team's own, whose name another
 * team may have too: its attempts are not told apart from theirs, so it is healthy.
 */
export function healthReader(given: {
  readonly catalog: ReadonlySet<string>;
  /** What the attempts of a provider since a time said of it, the latest first, of at most `limit` attempts. */
  readonly read: (
    provider: string,
    since: number,
    limit: number,
  ) => Promise<readonly Observation[]>;
  readonly now?: () => number;
}): (provider: string) => Promise<ProviderHealth> {
  const now = given.now ?? Date.now;
  const kept = new Map<
    string,
    { readonly at: number; readonly health: Promise<ProviderHealth> }
  >();
  return (provider) => {
    if (!given.catalog.has(provider)) return Promise.resolve(ALL_HEALTHY);
    const at = now();
    const found = kept.get(provider);
    if (found !== undefined && at - found.at < HEALTH_TTL_MS)
      return found.health;
    const health = given
      .read(provider, at - HEALTH_LOOKBACK_MS, HEALTH_READ_LIMIT)
      .then(providerHealthOf);
    kept.set(provider, { at, health });
    // A read that failed is not kept: the next asks again.
    health.catch(() => {
      if (kept.get(provider)?.health === health) kept.delete(provider);
    });
    return health;
  };
}
