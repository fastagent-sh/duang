import { Badge } from "@duang-ai/ui/components/badge";
import { Button } from "@duang-ai/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
import { UserMark } from "../shell/user-mark";
import type { Member, Role } from "./members-queries";

/** The people in the team, with what an owner can do to each of them but themself. */
export function MembersTable({
  members,
  you,
  manageable,
  onChangeRole,
  onRemove,
}: {
  members: readonly Member[];
  /** The id of the person looking. */
  you: string | undefined;
  /** The person looking is an owner. */
  manageable: boolean;
  onChangeRole(member: Member, role: Role): void;
  onRemove(member: Member): void;
}) {
  const t = useM();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t.members_col_person()}</TableHead>
          <TableHead>{t.common_role()}</TableHead>
          <TableHead>{t.members_col_joined()}</TableHead>
          <TableHead className="w-10">
            <span className="sr-only">{t.common_actions()}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {members.map((member) => {
          const itself = member.user.id === you;
          const other: Role = member.role === "owner" ? "member" : "owner";
          return (
            <TableRow key={member.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <UserMark name={member.user.name} image={member.user.image} />
                  <div className="grid min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">
                        {member.user.name}
                      </span>
                      {itself && (
                        <Badge variant="outline">{t.common_you()}</Badge>
                      )}
                    </div>
                    {member.user.email !== member.user.name && (
                      <span className="truncate text-xs text-muted-foreground">
                        {member.user.email}
                      </span>
                    )}
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant="secondary" className="-ml-2">
                  {member.role === "owner"
                    ? t.common_role_owner()
                    : t.common_role_member()}
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {formatDay(member.created_at)}
              </TableCell>
              <TableCell>
                {manageable && !itself && (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="outline"
                          size="icon-sm"
                          aria-label={t.common_actions_for({
                            name: member.user.name,
                          })}
                        />
                      }
                    >
                      <MoreHorizontal />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => onChangeRole(member, other)}
                      >
                        {other === "owner"
                          ? t.members_make_owner()
                          : t.members_make_member()}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => onRemove(member)}
                      >
                        {t.members_remove_from_team()}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
