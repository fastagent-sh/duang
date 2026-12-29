import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { StatusBadge } from "@duang-ai/ui/blocks/status-badge";
import { Badge } from "@duang-ai/ui/components/badge";
import { Button } from "@duang-ai/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@duang-ai/ui/components/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@duang-ai/ui/components/table";
import { MoreHorizontal } from "lucide-react";
import { useM } from "../i18n";
import { formatDay } from "../lib/dates";
import type { User, UserAction } from "./users-queries";

/** What the menu of a person offers: the actions on them, and a new password. */
export type Choice = UserAction | "reset_password";

/** The people who can sign in, and whether they can, with what can be done to each but oneself. */
export function UsersTable({
  users,
  you,
  onChoose,
}: {
  users: readonly User[];
  /** The id of the person looking. */
  you: string | undefined;
  onChoose(user: User, choice: Choice): void;
}) {
  const t = useM();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t.users_col_user()}</TableHead>
          <TableHead>{t.common_role()}</TableHead>
          <TableHead>{t.common_status()}</TableHead>
          <TableHead>{t.common_added()}</TableHead>
          <TableHead className="w-10">
            <span className="sr-only">{t.common_actions()}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {users.map((user) => (
          <TableRow key={user.id}>
            <TableCell>
              <div className="flex items-center gap-3">
                <EntityMark name={user.name} />
                <div className="grid min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{user.name}</span>
                    {user.id === you && (
                      <Badge variant="outline">{t.common_you()}</Badge>
                    )}
                  </div>
                  {user.email !== user.name && (
                    <span className="truncate text-xs text-muted-foreground">
                      {user.email}
                    </span>
                  )}
                </div>
              </div>
            </TableCell>
            <TableCell>
              <Badge variant="secondary">
                {user.administrator
                  ? t.users_role_admin()
                  : t.users_role_user()}
              </Badge>
            </TableCell>
            <TableCell>
              {user.banned ? (
                <StatusBadge tone="danger">
                  {t.users_status_banned()}
                </StatusBadge>
              ) : (
                <StatusBadge tone="success">{t.common_active()}</StatusBadge>
              )}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {formatDay(user.created_at)}
            </TableCell>
            <TableCell>
              {user.id !== you && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="outline"
                        size="icon-sm"
                        aria-label={t.common_actions_for({ name: user.name })}
                      />
                    }
                  >
                    <MoreHorizontal />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={() => onChoose(user, "reset_password")}
                    >
                      {t.users_action_reset_password()}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        onChoose(
                          user,
                          user.administrator
                            ? "remove_administrator"
                            : "make_administrator",
                        )
                      }
                    >
                      {user.administrator
                        ? t.users_action_remove_admin()
                        : t.users_action_make_admin()}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => onChoose(user, "sign_out")}
                    >
                      {t.users_action_sign_out_everywhere()}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        onChoose(user, user.banned ? "unban" : "ban")
                      }
                    >
                      {user.banned
                        ? t.users_action_unban()
                        : t.users_action_ban()}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => onChoose(user, "remove")}
                    >
                      {t.common_delete()}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
