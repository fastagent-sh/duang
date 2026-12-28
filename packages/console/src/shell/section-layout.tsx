import { Page, PageHeader } from "@duang-ai/ui/blocks/page";
import { PageTab, PageTabs } from "@duang-ai/ui/blocks/page-tabs";
import type { ReactNode } from "react";
import { useM } from "../i18n";
import { useTeam } from "../teams/team-layout";
import { navLabel } from "./breadcrumbs";
import { Link, Navigate, Outlet, usePathActive } from "./routing";
import type { TeamSection, TeamTab } from "./team-pages";

function Tab({ to, tab }: { to: string; tab: TeamTab }) {
  const active = usePathActive(to, false);
  useM();
  return (
    <PageTab active={active} render={<Link to={to} />}>
      {navLabel(tab.label)}
    </PageTab>
  );
}

/** A page of a team that is made of tabs: its title, the tabs, and the tab that is open. */
export function SectionLayout({
  section,
  description,
}: {
  section: TeamSection;
  description?: ReactNode;
}) {
  const team = useTeam();
  const t = useM();
  const at = `/teams/${team.id}${section.path}`;
  const title = navLabel(section.label);
  const resolvedDescription =
    description ??
    (section.path === "/developers"
      ? t.shell_section_dev_desc()
      : section.path === "/settings"
        ? t.shell_section_settings_desc()
        : undefined);
  return (
    <Page>
      <div className="grid gap-4">
        <PageHeader title={title} description={resolvedDescription} />
        <PageTabs label={title}>
          {section.tabs.map((tab) => (
            <Tab key={tab.path} to={`${at}${tab.path}`} tab={tab} />
          ))}
        </PageTabs>
      </div>
      <Outlet />
    </Page>
  );
}

/** A section's own address, which opens its first tab. */
export function FirstTab({ section }: { section: TeamSection }) {
  const team = useTeam();
  return (
    <Navigate
      replace
      to={`/teams/${team.id}${section.path}${section.tabs[0].path}`}
    />
  );
}

/** What a tab is for, in a sentence, with the one thing it is mostly for at the end. */
export function TabIntro({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <p className="max-w-2xl text-sm text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}
