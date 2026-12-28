import { EntityMark } from "@duang-ai/ui/blocks/entity-mark";
import { Badge } from "@duang-ai/ui/components/badge";
import { Button } from "@duang-ai/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@duang-ai/ui/components/table";
import { useM } from "../i18n";
import { formatDay } from "../lib/dates";
import { CopyLinkButton } from "./copy-link-button";
import { invitationLink } from "./invitation-link";
import type { Invitation } from "./members-queries";

/** Those who were invited and have not accepted: copy the link or withdraw the invitation. */
export function InvitationsTable({
  invitations,
  onCancel,
}: {
  invitations: readonly Invitation[];
  onCancel(invitation: Invitation): void;
}) {
  const t = useM();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t.invite_col_invited()}</TableHead>
          <TableHead>{t.common_role()}</TableHead>
          <TableHead>{t.invite_col_invited_by()}</TableHead>
          <TableHead>{t.invite_col_expires()}</TableHead>
          <TableHead>{t.invite_col_link()}</TableHead>
          <TableHead className="w-1">{t.invite_col_action()}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {invitations.map((invitation) => (
          <TableRow key={invitation.id}>
            <TableCell>
              <div className="flex items-center gap-3">
                <EntityMark name={invitation.email} />
                <span className="truncate font-medium">{invitation.email}</span>
              </div>
            </TableCell>
            <TableCell>
              <Badge variant="secondary" className="-ml-2">
                {invitation.role === "owner"
                  ? t.common_role_owner()
                  : t.common_role_member()}
              </Badge>
            </TableCell>
            <TableCell>
              <div className="grid min-w-0">
                <span className="truncate text-sm">
                  {invitation.inviter.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatDay(invitation.created_at)}
                </span>
              </div>
            </TableCell>
            <TableCell className="text-muted-foreground">
              {formatDay(invitation.expires_at)}
            </TableCell>
            <TableCell>
              <CopyLinkButton
                className="-ml-2.5"
                link={invitationLink(invitation.id)}
                label={t.invite_copy_link_for({ email: invitation.email })}
              />
            </TableCell>
            <TableCell className="w-1">
              <Button
                variant="destructive"
                size="sm"
                className="-ml-2.5"
                aria-label={t.invite_cancel_for({ email: invitation.email })}
                onClick={() => onCancel(invitation)}
              >
                {t.common_cancel()}
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
