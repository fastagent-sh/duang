import {
  Activity,
  Bot,
  Code,
  Database,
  House,
  type LucideIcon,
  Plug,
  Settings,
} from "lucide-react";

/** A page of a team: where it is under the team, what it is called, and its icon. */
export interface TeamPage {
  readonly path: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

/** A part of a page that has an address of its own, under the page's. */
export interface TeamTab {
  readonly path: string;
  readonly label: string;
}

/** A page of a team that is made of parts, each a tab; its own address opens the first. */
export interface TeamSection extends TeamPage {
  readonly tabs: readonly [TeamTab, ...TeamTab[]];
}

/**
 * The pages of what a team's agents do, in the order the sidebar lists them. The pages an app
 * adds come after them.
 */
export const TEAM_PAGES: readonly TeamPage[] = [
  { path: "", label: "Home", icon: House },
  { path: "/data", label: "Data", icon: Database },
  { path: "/apps", label: "Apps", icon: Plug },
  { path: "/agents", label: "Agents", icon: Bot },
  { path: "/activity", label: "Activity", icon: Activity },
];

/** What a person who builds with duang needs: the protocol addresses and the team's own APIs. */
export const DEVELOPERS: TeamSection = {
  path: "/developers",
  label: "Developers",
  icon: Code,
  tabs: [
    { path: "/connect", label: "Connect" },
    { path: "/apis", label: "Custom APIs" },
  ],
};

/** The team itself: who is in it. */
export const SETTINGS: TeamSection = {
  path: "/settings",
  label: "Settings",
  icon: Settings,
  tabs: [{ path: "/members", label: "Members" }],
};

/** The pages under the line in the sidebar, apart from what the team's agents do. */
export const TEAM_SECTIONS: readonly TeamSection[] = [DEVELOPERS, SETTINGS];
