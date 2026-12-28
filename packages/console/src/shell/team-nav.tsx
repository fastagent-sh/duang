import {
  SidebarGroup,
  SidebarMenu,
  SidebarSeparator,
} from "@duang-ai/ui/components/sidebar";
import { useConsoleOptions } from "../console-options";
import { useLocale, useM } from "../i18n";
import type { Team } from "../teams/teams-queries";
import { navLabel } from "./breadcrumbs";
import { NavItem } from "./nav-item";
import { TEAM_PAGES, TEAM_SECTIONS } from "./team-pages";

/**
 * The pages of a team: what its agents do first, with those an app adds after them, and below a
 * line the pages for building with duang and for the team itself.
 */
export function TeamNav({ team }: { team: Team }) {
  const { teamPages = [] } = useConsoleOptions();
  const locale = useLocale((state) => state.locale);
  useM();
  const home = `/teams/${team.id}`;
  return (
    <>
      <SidebarGroup>
        <SidebarMenu>
          {[...TEAM_PAGES, ...teamPages].map((page) => (
            <NavItem
              key={page.path}
              to={`${home}${page.path}`}
              label={
                locale === "zh-cn" &&
                "labelZh" in page &&
                typeof page.labelZh === "string" &&
                page.labelZh !== ""
                  ? page.labelZh
                  : navLabel(page.label)
              }
              icon={page.icon}
            />
          ))}
        </SidebarMenu>
      </SidebarGroup>
      <SidebarSeparator />
      <SidebarGroup>
        <SidebarMenu>
          {TEAM_SECTIONS.map((section) => (
            <NavItem
              key={section.label}
              to={`${home}${section.path}`}
              label={navLabel(section.label)}
              icon={section.icon}
              // A section is open whichever of its tabs is.
              end={false}
            />
          ))}
        </SidebarMenu>
      </SidebarGroup>
    </>
  );
}
