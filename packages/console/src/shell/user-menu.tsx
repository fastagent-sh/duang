import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@duang-ai/ui/components/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@duang-ai/ui/components/sidebar";
import { ChevronsUpDown, LogOut } from "lucide-react";
import { useM } from "../i18n";
import { useSession, useSignOut } from "../session/session-queries";
import { LocaleToggle } from "./locale-toggle";
import { ThemeToggle } from "./theme-toggle";
import { UserMark } from "./user-mark";

/** Who is signed in, appearance settings, and ending the session. */
export function UserMenu() {
  const { session } = useSession();
  const { signOut } = useSignOut();
  const t = useM();
  if (!session) return null;
  const displayName = session.user.name || session.user.email;
  const showEmail =
    session.user.name !== "" && session.user.name !== session.user.email;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton size="lg" tooltip={displayName} />}
          >
            <UserMark name={displayName} image={session.user.image} size="md" />
            <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate text-sm font-medium">
                {displayName}
              </span>
              {showEmail && (
                <span className="truncate text-xs text-muted-foreground">
                  {session.user.email}
                </span>
              )}
            </div>
            <ChevronsUpDown className="text-muted-foreground group-data-[collapsible=icon]:hidden" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="start"
            className="w-(--anchor-width) min-w-64"
          >
            <div className="flex items-center gap-3 px-2 py-2">
              <UserMark
                name={displayName}
                image={session.user.image}
                size="lg"
              />
              <div className="grid min-w-0 leading-tight">
                <span className="truncate text-sm font-semibold">
                  {displayName}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {session.user.email}
                </span>
              </div>
            </div>
            <DropdownMenuSeparator />
            <ThemeToggle />
            <LocaleToggle />
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={signOut}>
                <LogOut />
                {t.common_sign_out()}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
