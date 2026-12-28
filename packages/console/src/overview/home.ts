import type { CallSummary } from "../calls/calls-queries";
import type { Connection } from "../connections/connections-queries";
import { appsOf, dataOf } from "../sources/arrange";
import type { Source } from "../sources/sources-queries";

/**
 * Where a team is: it has no agent yet (`connect`), has one that has made no call (`try`), or has
 * agents at work (`use`). What the first page leads with follows from it.
 */
export type Stage = "connect" | "try" | "use";

export function stageOf(given: {
  /** How many agents act for the team: approved clients and keys. */
  agents: number;
  calls: number;
}): Stage {
  if (given.calls > 0) return "use";
  return given.agents > 0 ? "try" : "connect";
}

const USABLE: readonly Source["state"][] = ["connected", "deployment", "free"];

/** Whether the team's agents can use the source now. */
export const usable = (source: Source): boolean =>
  USABLE.includes(source.state);

/** How many sources are shown on the first page, of those the team has of a kind. */
export const SHOWN_SOURCES = 6;

const FEATURED_SUBJECTS = [
  "people",
  "companies",
  "google-search",
  "tiktok",
  "xiaohongshu",
  "amazon",
] as const;

const FEATURED_APPS = [
  "github",
  "slack",
  "linear",
  "notion",
  "hubspot",
  "google-search-console",
  "vercel",
  "supabase",
  "figma",
  "discord",
] as const;

function appRank(name: string): number {
  const index = (FEATURED_APPS as readonly string[]).indexOf(name);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

/** Pick up to six featured subjects for the overview Data card. */
export function featuredSubjectsOf<T extends { readonly subject: string }>(
  groups: readonly T[],
): T[] {
  const featured = FEATURED_SUBJECTS.flatMap((slug) => {
    const found = groups.find((group) => group.subject === slug);
    return found === undefined ? [] : [found];
  });
  const rest = groups.filter(
    (group) =>
      !(FEATURED_SUBJECTS as readonly string[]).includes(group.subject),
  );
  return [...featured, ...rest].slice(0, SHOWN_SOURCES);
}

/**
 * The sources of a kind to be listed on the first page: usable sources first, then featured
 * popular apps (for `app`) so the overview surfaces recognizable workspaces ahead of obscure names.
 */
export function previewOf(
  sources: readonly Source[],
  kind: Source["kind"],
): { shown: Source[]; more: number; usable: number; total: number } {
  const all = kind === "data" ? dataOf(sources) : appsOf(sources);
  const ordered =
    kind === "app"
      ? [
          ...all.filter(usable),
          ...all
            .filter((source) => !usable(source))
            .sort(
              (a, b) =>
                appRank(a.name) - appRank(b.name) ||
                a.title.localeCompare(b.title),
            ),
        ]
      : all;
  return {
    shown: ordered.slice(0, SHOWN_SOURCES),
    more: Math.max(0, ordered.length - SHOWN_SOURCES),
    usable: all.filter(usable).length,
    total: all.length,
  };
}

type ActionCall = Extract<CallSummary, { state: "needs_user_action" }>;

/**
 * What needs a person: a connected account that stopped working, an account an agent asked for,
 * or a balance top-up an agent could not run without.
 */
export type Attention =
  | {
      readonly kind: "stopped";
      readonly provider: string;
      /** The source, when the team's sources have loaded and include it. */
      readonly source: Source | undefined;
      /** The broken connection, when the team's connections have loaded. */
      readonly connection: Connection | undefined;
      /** The latest recent call blocked by this broken account, when one exists. */
      readonly call: ActionCall | undefined;
    }
  | {
      readonly kind: "asked";
      readonly call: ActionCall;
      readonly provider: string;
      /** The source, when the team's sources have loaded and include it. */
      readonly source: Source | undefined;
    }
  | {
      readonly kind: "top_up";
      readonly call: ActionCall;
    };

/** Display label for a stopped account: `Provider (Account)` unless the two names match. */
export function stoppedTitleOf(
  item: Extract<Attention, { kind: "stopped" }>,
): string {
  const providerTitle = item.source?.title ?? item.provider;
  const account = item.connection?.name;
  if (
    account === undefined ||
    account === "" ||
    account === providerTitle ||
    account === item.provider
  )
    return providerTitle;
  return `${providerTitle} (${account})`;
}

/** Detail destination for an action item: the blocked call when one exists, else the provider page. */
export function attentionPath(teamId: string, item: Attention): string {
  if (item.kind === "stopped") {
    return item.call !== undefined
      ? `/teams/${teamId}/activity/${encodeURIComponent(item.call.call_id)}`
      : `/teams/${teamId}/providers/${encodeURIComponent(item.provider)}`;
  }
  return `/teams/${teamId}/activity/${encodeURIComponent(item.call.call_id)}`;
}

export interface AttentionInput {
  readonly sources?: readonly Source[] | undefined;
  readonly connections?: readonly Connection[] | undefined;
  readonly calls?: readonly CallSummary[] | undefined;
  /**
   * True once either connections or sources have loaded or both failed to load, so `connect_account`
   * calls do not flash for already-connected providers while still loading yet still appear if both
   * account queries fail.
   */
  readonly accountsSettled?: boolean | undefined;
}

/**
 * What needs attention: every connected account that stopped working, an account an agent asked
 * for in the latest calls that the team has not connected since (once per provider), and a balance
 * top-up when no later deployment-paid call has succeeded.
 */
export function attentionOf(given: AttentionInput): Attention[] {
  const sourceByName = new Map(
    (given.sources ?? []).map((one) => [one.name, one]),
  );
  const calls = given.calls ?? [];
  const latestByConnectionId = new Map<string, ActionCall>();
  const latestUnscopedByProvider = new Map<string, ActionCall>();
  const latestAnyByProvider = new Map<string, ActionCall>();

  for (const call of calls) {
    if (
      call.state !== "needs_user_action" ||
      call.user_action.kind !== "connect_account"
    )
      continue;
    const { provider, connection } = call.user_action;
    if (!latestAnyByProvider.has(provider))
      latestAnyByProvider.set(provider, call);
    if (connection !== undefined) {
      if (!latestByConnectionId.has(connection))
        latestByConnectionId.set(connection, call);
    } else if (!latestUnscopedByProvider.has(provider)) {
      latestUnscopedByProvider.set(provider, call);
    }
  }

  const attention: Attention[] = [];

  if (given.connections !== undefined) {
    const broken = given.connections.filter(
      (one) => one.state.kind === "needs_authorization",
    );
    const brokenCountByProvider = new Map<string, number>();
    for (const one of broken) {
      brokenCountByProvider.set(
        one.provider,
        (brokenCountByProvider.get(one.provider) ?? 0) + 1,
      );
    }
    for (const connection of broken) {
      const matchedCall =
        latestByConnectionId.get(connection.id) ??
        (brokenCountByProvider.get(connection.provider) === 1
          ? latestUnscopedByProvider.get(connection.provider)
          : undefined);
      attention.push({
        kind: "stopped",
        provider: connection.provider,
        source: sourceByName.get(connection.provider),
        connection,
        call: matchedCall,
      });
    }
  } else if (given.sources !== undefined) {
    for (const source of given.sources) {
      if (source.state !== "stopped") continue;
      attention.push({
        kind: "stopped",
        provider: source.name,
        source,
        connection: undefined,
        call: latestAnyByProvider.get(source.name),
      });
    }
  }

  const accountsReady =
    given.connections !== undefined ||
    given.sources !== undefined ||
    given.accountsSettled === true;
  const asked = new Set<string>();
  let walletWorking = false;
  let topUpAdded = false;

  for (const call of calls) {
    if (
      (call.state === "succeeded" || call.state === "no_result") &&
      call.served_by.credential === "duang"
    ) {
      walletWorking = true;
      continue;
    }
    if (call.state !== "needs_user_action") continue;
    if (call.user_action.kind === "top_up") {
      if (!walletWorking && !topUpAdded) {
        topUpAdded = true;
        attention.push({ kind: "top_up", call });
      }
      continue;
    }
    if (!accountsReady) continue;
    const provider = call.user_action.provider;
    if (asked.has(provider)) continue;
    if (given.connections !== undefined) {
      const own = given.connections.filter((one) => one.provider === provider);
      if (own.length > 0) continue;
    } else {
      const source = sourceByName.get(provider);
      // Only a team-connected or already-stopped source supersedes `connect_account`;
      // `"deployment"` and `"free"` do not mean the team connected its own account.
      if (
        source !== undefined &&
        (source.state === "connected" || source.state === "stopped")
      )
        continue;
    }
    asked.add(provider);
    attention.push({
      kind: "asked",
      call,
      provider,
      source: sourceByName.get(provider),
    });
  }
  return attention;
}
