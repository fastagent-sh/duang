import {
  SidebarMenuButton,
  SidebarMenuItem,
} from "@duang-ai/ui/components/sidebar";
import type { LucideIcon } from "lucide-react";
import { Link, usePathActive } from "./routing";

/**
 * A page in the sidebar. The page that is open is marked; the others are quieter, and the
 * sidebar is narrowed to its icons, the label is what a hover says.
 */
export function NavItem({
  to,
  label,
  icon: Icon,
  end = true,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Whether it is marked only at its own address, and not at the addresses under it too. */
  end?: boolean;
}) {
  const active = usePathActive(to, end);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={label}
        className="text-muted-foreground"
        render={<Link to={to} />}
      >
        <Icon />
        {label}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
