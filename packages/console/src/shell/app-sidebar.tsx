import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@duang-ai/ui/components/sidebar";
import { useConsoleOptions } from "../console-options";
import { useActiveTeam } from "../teams/active-team-store";
import { TeamSwitcher } from "../teams/team-switcher";
import { useTeams } from "../teams/teams-queries";
import { AdministrationNav } from "./administration-nav";
import { useMatchedTeamId } from "./routing";
import { TeamNav } from "./team-nav";
import { UserMenu } from "./user-menu";

/** Where a signed-in person is, and where else they can go. */
export function AppSidebar() {
  const { teams } = useTeams();
  const { renderSidebarFooter } = useConsoleOptions();
  // The team of the address, or else the one the person had open: the pages that belong to no team
  // (the users of the deployment, creating a team) do not take the team's pages away.
  const open = useMatchedTeamId();
  const remembered = useActiveTeam((state) => state.teamId);
  // "/teams/new" is matched as a team called "new", which no team is.
  const current =
    teams?.find((team) => team.id === open) ??
    teams?.find((team) => team.id === remembered);
  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <TeamSwitcher teams={teams} current={current} />
      </SidebarHeader>
      <SidebarContent>
        {current && <TeamNav team={current} />}
        <AdministrationNav />
      </SidebarContent>
      <SidebarFooter>
        {renderSidebarFooter?.({ team: current })}
        <UserMenu />
      </SidebarFooter>
    </Sidebar>
  );
}
