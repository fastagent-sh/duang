import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button } from "@duang-ai/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@duang-ai/ui/components/empty";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@duang-ai/ui/components/select";
import { Tabs, TabsList, TabsTrigger } from "@duang-ai/ui/components/tabs";
import { Mail, Search, UserPlus } from "lucide-react";
import { useState } from "react";
import { useM } from "../i18n";
import { useSession } from "../session/session-queries";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { matches, SearchField } from "../shell/search-field";
import { TabIntro } from "../shell/section-layout";
import { useTeam } from "../teams/team-layout";
import { CancelInvitationDialog } from "./cancel-invitation-dialog";
import { InvitationsTable } from "./invitations-table";
import { InviteMemberDialog } from "./invite-member-dialog";
import { memberProblemMessage } from "./member-problems";
import {
  type Invitation,
  type Member,
  type Role,
  useChangeRole,
  useInvitations,
  useMembers,
} from "./members-queries";
import { MembersTable } from "./members-table";
import { RemoveMemberDialog } from "./remove-member-dialog";

type RoleFilter = "all" | Role;

/** The people in the team, with tabbed pending invitations, search, role filtering, and dialog invites for owners. */
export function MembersPage() {
  const team = useTeam();
  const t = useM();
  const owner = team.role === "owner";
  const { session } = useSession();
  const members = useMembers(team.id);
  const invitations = useInvitations(team.id, owner);
  const changeRole = useChangeRole(team.id);
  const [tab, setTab] = useState<"members" | "invitations">("members");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [canceling, setCanceling] = useState<Invitation | null>(null);

  const membersTabLabel =
    members.members === undefined
      ? t.members_section_title()
      : t.members_section_title_count({
          count: String(members.members.length),
        });

  const invitationsTabLabel =
    invitations.invitations === undefined
      ? t.team_pending_invitations_title()
      : t.members_pending_count({
          count: String(invitations.invitations.length),
        });

  const roleOptions = [
    { value: "all", label: t.members_filter_role_all() },
    { value: "owner", label: t.common_role_owner() },
    { value: "member", label: t.common_role_member() },
  ] as const;

  const filteredMembers = (members.members ?? []).filter((member) => {
    if (roleFilter !== "all" && member.role !== roleFilter) return false;
    return matches(search, [member.user.name, member.user.email]);
  });

  const filteredInvitations = (invitations.invitations ?? []).filter(
    (invitation) => {
      if (roleFilter !== "all" && invitation.role !== roleFilter) return false;
      return matches(search, [invitation.email, invitation.inviter.name]);
    },
  );

  const activeTab = owner ? tab : "members";

  return (
    <>
      <TabIntro
        action={
          owner && (
            <Button onClick={() => setInviteOpen(true)}>
              <UserPlus />
              {t.members_invite_section()}
            </Button>
          )
        }
      >
        {owner
          ? t.members_intro_owner({ teamName: team.name })
          : t.members_intro_member({ teamName: team.name })}
      </TabIntro>

      <div className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {owner ? (
            <Tabs
              value={activeTab}
              onValueChange={(next) => {
                if (next === "members" || next === "invitations") setTab(next);
              }}
            >
              <TabsList aria-label={t.members_tabs_label()}>
                <TabsTrigger value="members">{membersTabLabel}</TabsTrigger>
                <TabsTrigger value="invitations">
                  {invitationsTabLabel}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : (
            <h2 className="text-base font-medium">{membersTabLabel}</h2>
          )}

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
            <div className="min-w-48 flex-1 sm:w-64 sm:flex-initial">
              <SearchField
                label={t.members_search_label()}
                value={search}
                onChange={setSearch}
              />
            </div>
            <Select
              items={roleOptions}
              value={roleFilter}
              onValueChange={(value) => {
                if (value === "all" || value === "owner" || value === "member")
                  setRoleFilter(value);
              }}
            >
              <SelectTrigger aria-label={t.common_role()} className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roleOptions.map((one) => (
                  <SelectItem key={one.value} value={one.value}>
                    {one.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {activeTab === "members" ? (
          <>
            {changeRole.problem !== null && (
              <Alert variant="destructive">
                <AlertDescription>
                  {memberProblemMessage(changeRole.problem)}
                </AlertDescription>
              </Alert>
            )}

            {members.problem !== null ? (
              <LoadFailure onRetry={members.retry}>
                {t.members_load_failed()}
              </LoadFailure>
            ) : members.members === undefined ? (
              <Loading />
            ) : filteredMembers.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Search />
                  </EmptyMedia>
                  <EmptyTitle>{t.members_no_match_title()}</EmptyTitle>
                  <EmptyDescription>
                    {t.members_no_match_desc()}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <MembersTable
                members={filteredMembers}
                you={session?.user.id}
                manageable={owner}
                onChangeRole={(member, role) =>
                  changeRole.changeRole(member.id, role)
                }
                onRemove={setRemoving}
              />
            )}
          </>
        ) : invitations.problem !== null ? (
          <LoadFailure onRetry={invitations.retry}>
            {t.members_pending_load_failed()}
          </LoadFailure>
        ) : invitations.invitations === undefined ? (
          <Loading />
        ) : invitations.invitations.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Mail />
              </EmptyMedia>
              <EmptyTitle>{t.members_pending_empty_title()}</EmptyTitle>
              <EmptyDescription>
                {t.members_pending_empty_desc()}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" onClick={() => setInviteOpen(true)}>
                <UserPlus />
                {t.members_invite_section()}
              </Button>
            </EmptyContent>
          </Empty>
        ) : filteredInvitations.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Search />
              </EmptyMedia>
              <EmptyTitle>{t.members_pending_no_match_title()}</EmptyTitle>
              <EmptyDescription>{t.members_no_match_desc()}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <InvitationsTable
            invitations={filteredInvitations}
            onCancel={setCanceling}
          />
        )}
      </div>

      {owner && (
        <InviteMemberDialog
          teamId={team.id}
          open={inviteOpen}
          onOpenChange={setInviteOpen}
        />
      )}
      {removing && (
        <RemoveMemberDialog
          team={team}
          target={removing}
          onClose={() => setRemoving(null)}
        />
      )}
      {canceling && (
        <CancelInvitationDialog
          team={team}
          target={canceling}
          onClose={() => setCanceling(null)}
        />
      )}
    </>
  );
}
