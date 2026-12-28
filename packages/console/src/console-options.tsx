import type { LucideIcon } from "lucide-react";
import { createContext, type ReactNode, useContext } from "react";
import type { CallResult } from "./calls/calls-queries";
import type { Source } from "./sources/sources-queries";
import type { Team } from "./teams/teams-queries";

/** A page of a team that an app adds to the sidebar, below the console's own. */
export type TeamPage = {
  /** Where it is under the team: `/billing` is `/teams/<id>/billing`. */
  path: string;
  label: string;
  /** Optional Chinese label shown when the console locale is `zh-cn`. */
  labelZh?: string;
  icon: LucideIcon;
};

export type SubjectPrice =
  | string
  | {
      readonly label: string;
      readonly tone?: "free" | "paid";
    };

/** What an app that embeds the console may customize. */
export type ConsoleOptions = {
  /** The name at the top of the sidebar and on the sign-in page. */
  productName?: string;
  /** Path where an unauthenticated visitor signs in (defaults to `/sign-in`). */
  signInPath?: string;
  /** Path where a new visitor can create an account (e.g. `/sign-up`), when self-sign-up is on. */
  signUpPath?: string;
  /** Extra sidebar entries inside a team. */
  teamPages?: readonly TeamPage[];
  /** Optional loader for the global static provider catalog, merged with per-team status. */
  loadProvidersCatalog?: () => Promise<readonly Source[]>;
  /** Optional in-app billing route for a team (used by insufficient-balance guidance). */
  billingPath?: (teamId: string) => string;
  /** Optional subtitle overriding the default description on the Data directory header. */
  dataSubtitle?: string;
  /** Optional slot rendered inside the sidebar footer above the user menu. */
  renderSidebarFooter?: (ctx: { readonly team: Team | undefined }) => ReactNode;
  /** Optional header actions on the team overview page (replaces default Connect agent button). */
  renderOverviewHeaderActions?: (ctx: { readonly team: Team }) => ReactNode;
  /** Optional leading KPI cell inside the team overview stats strip (e.g. Cloud balance). */
  renderOverviewBalanceStat?: (ctx: { readonly team: Team }) => ReactNode;
  /** Optional slot rendered near the top of the team overview page. */
  renderOverviewTop?: (ctx: { readonly team: Team }) => ReactNode;
  /** Optional slot rendered below the Data page header. */
  renderDataBanner?: (ctx: { readonly team: Team }) => ReactNode;
  /** Optional slot rendered below the provider status line on the Source detail page. */
  renderSourceBanner?: (ctx: {
    readonly team: Team;
    readonly source: Source;
  }) => ReactNode;
  /** Optional slot rendered below the facts grid on a Call detail page. */
  renderCallBilling?: (ctx: {
    readonly team: Team;
    readonly call: CallResult;
  }) => ReactNode;
  /** Optional starting price badge for a data subject (e.g. "From $0.0045", "Free", "Pay per call"). */
  formatSubjectPrice?: (subject: string) => SubjectPrice | null;
  /** Optional price label for a single capability (e.g. "$0.0045 / call"). */
  formatCapabilityPrice?: (capabilityName: string) => string | null;
  /** Optional starting price label for a data provider (e.g. "From $0.0015" or "Free"). */
  formatSourcePrice?: (sourceName: string) => string | null;
  /** Optional per-provider OAuth user scopes shown in guided workspace app setup. */
  workspaceScopes?: Readonly<Record<string, readonly string[]>>;
};

const Options = createContext<ConsoleOptions>({});

export const ConsoleOptionsProvider = Options.Provider;

export function useConsoleOptions(): ConsoleOptions {
  return useContext(Options);
}

export const DEFAULT_PRODUCT_NAME = "duang";
