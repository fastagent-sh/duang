import { Badge } from "@duang-ai/ui/components/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@duang-ai/ui/components/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@duang-ai/ui/components/sidebar";
import {
  Check,
  ChevronsUpDown,
  Mail,
  Plus,
  UserPlus,
  Users,
} from "lucide-react";
import { useConsoleOptions } from "../console-options";
import { useM } from "../i18n";
import { useUserInvitations } from "../members/members-queries";
import { Link, useLocation } from "../shell/routing";
import { useIsCustomProvider } from "../sources/sources-queries";
import { teamSwitchPath } from "./team-switch-target";
import type { Team } from "./teams-queries";

/**
 * The team that is open, with the teams the person is in, pending invitations addressed to them,
 * what only an owner of it may do, and the way to start another.
 */
export function TeamSwitcher({
  teams,
  current,
}: {
  teams: readonly Team[] | undefined;
  current: Team | undefined;
}) {
  const { invitations } = useUserInvitations();
  const { teamPages = [] } = useConsoleOptions();
  const { pathname } = useLocation();
  const isCustomProvider = useIsCustomProvider(current?.id);
  const t = useM();
  const pendingCount = invitations?.length ?? 0;
  const extraPaths = teamPages.map((page) => page.path);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                className="h-9 gap-2 px-2"
                tooltip={current?.name ?? t.team_switcher_teams()}
              />
            }
          >
            <Users className="hidden group-data-[collapsible=icon]:block" />
            <span className="flex-1 truncate font-semibold group-data-[collapsible=icon]:hidden">
              {current?.name ?? t.team_switcher_teams()}
            </span>
            {pendingCount > 0 && (
              <Badge
                variant="secondary"
                className="shrink-0 px-1.5 text-xs group-data-[collapsible=icon]:hidden"
              >
                {pendingCount}
              </Badge>
            )}
            <ChevronsUpDown className="text-muted-foreground group-data-[collapsible=icon]:hidden" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="w-(--anchor-width) min-w-64"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                {t.team_switcher_your_teams()}
              </DropdownMenuLabel>
              {teams?.map((team) => (
                <DropdownMenuItem
                  key={team.id}
                  render={
                    <Link
                      to={teamSwitchPath(pathname, current?.id, team.id, {
                        extraPaths,
                        isCustomProvider,
                      })}
                    />
                  }
                >
                  <span className="truncate font-medium">{team.name}</span>
                  <Badge
                    variant="secondary"
                    className="shrink-0 px-1.5 text-xs font-normal"
                  >
                    {team.role === "owner"
                      ? t.common_role_owner()
                      : t.common_role_member()}
                  </Badge>
                  <span className="flex-1" />
                  <Check
                    className={
                      team.id === current?.id ? "opacity-100" : "opacity-0"
                    }
                  />
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            {invitations !== undefined && invitations.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    {t.team_pending_invitations_title()}
                  </DropdownMenuLabel>
                  {invitations.map((invitation) => (
                    <DropdownMenuItem
                      key={invitation.id}
                      render={<Link to={`/invitations/${invitation.id}`} />}
                    >
                      <Mail />
                      <span className="flex-1 truncate">
                        {invitation.team.name}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {current?.role === "owner" && (
                <DropdownMenuItem
                  render={<Link to={`/teams/${current.id}/settings/members`} />}
                >
                  <UserPlus />
                  {t.team_switcher_invite_members()}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                render={<Link to="/teams/new" />}
                className="items-start py-2"
              >
                <Plus className="mt-0.5" />
                <div className="grid leading-tight">
                  <span className="font-medium">{t.common_create_team()}</span>
                  <span className="text-xs text-muted-foreground">
                    {t.team_switcher_create_description()}
                  </span>
                </div>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
