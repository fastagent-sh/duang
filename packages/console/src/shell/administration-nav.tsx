import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
} from "@duang-ai/ui/components/sidebar";
import { UserCog } from "lucide-react";
import { useM } from "../i18n";
import { useSession } from "../session/session-queries";
import { NavItem } from "./nav-item";

/** The pages for administering the deployment, which only its administrators have. */
export function AdministrationNav() {
  const { session } = useSession();
  const t = useM();
  if (!session?.user.administrator) return null;
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t.shell_admin_group()}</SidebarGroupLabel>
      <SidebarMenu>
        <NavItem to="/admin/users" label={t.users_title()} icon={UserCog} />
      </SidebarMenu>
    </SidebarGroup>
  );
}
