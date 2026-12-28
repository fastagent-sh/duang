import {
  CenteredPanel,
  CenteredPanelContent,
  CenteredPanelDescription,
  CenteredPanelHeader,
  CenteredPanelTitle,
} from "@duang-ai/ui/blocks/centered-panel";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Badge } from "@duang-ai/ui/components/badge";
import { Button } from "@duang-ai/ui/components/button";
import { Field, FieldLabel } from "@duang-ai/ui/components/field";
import { Input } from "@duang-ai/ui/components/input";
import { Separator } from "@duang-ai/ui/components/separator";
import { type FormEvent, useState } from "react";
import { m, useM } from "../i18n";
import { formatDay } from "../lib/dates";
import { safeReturnPath } from "../lib/return-path";
import { offerProblemMessage } from "../members/member-problems";
import {
  type UserInvitation,
  useAcceptInvitation,
  useRejectInvitation,
  useUserInvitations,
} from "../members/members-queries";
import { useSignOut } from "../session/session-queries";
import { useNavigate, useSearchParams } from "../shell/routing";
import { type CreateTeamProblem, useCreateTeam } from "./teams-queries";

const MESSAGES: Record<CreateTeamProblem, () => string> = {
  name_invalid: () => m.team_create_err_name_invalid(),
  unreachable: () => m.common_server_unreachable(),
  failed: () => m.team_create_err_failed(),
};

/** Another team, from inside the app: centered in what the sidebar leaves. */
export function CreateTeamPage() {
  const t = useM();
  return (
    <div className="flex min-h-[calc(100svh-8rem)] items-center justify-center p-4">
      <CreateTeamSection title={t.common_create_team()} />
    </div>
  );
}

/** The first team, for someone who is in none: pending invitations come first if any wait. */
export function FirstTeamPage() {
  const t = useM();
  const { signOut } = useSignOut();
  const pendingInvitations = useUserInvitations();
  const hasInvitations =
    pendingInvitations.invitations !== undefined &&
    pendingInvitations.invitations.length > 0;
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-8 p-4">
      {hasInvitations && pendingInvitations.invitations !== undefined && (
        <>
          <PendingInvitationsSection
            invitations={pendingInvitations.invitations}
          />
          <Separator className="w-full max-w-md" />
        </>
      )}
      <CreateTeamSection
        title={
          hasInvitations
            ? t.team_create_or_new_title()
            : t.team_create_first_title()
        }
      />
      <Button variant="ghost" size="sm" onClick={signOut}>
        {t.common_sign_out()}
      </Button>
    </main>
  );
}

function PendingInvitationsSection({
  invitations,
}: {
  invitations: readonly UserInvitation[];
}) {
  const t = useM();
  const navigate = useNavigate();
  const accepting = useAcceptInvitation();
  const rejecting = useRejectInvitation();
  const trouble = accepting.problem ?? rejecting.problem;
  const busy = accepting.pending || rejecting.pending;

  return (
    <CenteredPanel>
      <CenteredPanelHeader>
        <CenteredPanelTitle>
          {t.team_pending_invitations_title()}
        </CenteredPanelTitle>
        <CenteredPanelDescription>
          {invitations.length === 1
            ? t.team_pending_invitations_single()
            : t.team_pending_invitations_multiple()}
        </CenteredPanelDescription>
      </CenteredPanelHeader>
      <CenteredPanelContent className="gap-3">
        {trouble !== null && (
          <Alert variant="destructive">
            <AlertDescription>{offerProblemMessage(trouble)}</AlertDescription>
          </Alert>
        )}
        {invitations.map((invitation) => (
          <div key={invitation.id} className="grid gap-3 rounded-md border p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="grid min-w-0">
                <span className="truncate font-medium">
                  {invitation.team.name}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {t.team_invited_meta({
                    inviterName: invitation.inviter.name,
                    expiresAt: formatDay(invitation.expires_at),
                  })}
                </span>
              </div>
              <Badge variant="secondary">
                {invitation.role === "owner"
                  ? t.common_role_owner()
                  : t.common_role_member()}
              </Badge>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                pending={accepting.pendingId === invitation.id}
                disabled={busy}
                onClick={() =>
                  accepting.accept(
                    (teamId) => navigate(`/teams/${teamId}`),
                    invitation.id,
                  )
                }
              >
                {t.common_accept()}
              </Button>
              <Button
                size="sm"
                variant="outline"
                pending={rejecting.pendingId === invitation.id}
                disabled={busy}
                onClick={() => rejecting.reject(undefined, invitation.id)}
              >
                {t.common_decline()}
              </Button>
            </div>
          </div>
        ))}
      </CenteredPanelContent>
    </CenteredPanel>
  );
}

function CreateTeamSection({ title }: { title: string }) {
  const t = useM();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const back = safeReturnPath(params.get("next"));
  const { createTeam, pending, problem } = useCreateTeam();
  const [name, setName] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    createTeam(name, (team) => navigate(back ?? `/teams/${team.id}`));
  }

  return (
    <CenteredPanel>
      <CenteredPanelHeader>
        <CenteredPanelTitle>{title}</CenteredPanelTitle>
        <CenteredPanelDescription>
          {t.team_create_description()}
        </CenteredPanelDescription>
      </CenteredPanelHeader>
      <CenteredPanelContent>
        <form className="grid gap-4" onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor="team-name">{t.common_name()}</FieldLabel>
            <Input
              id="team-name"
              required
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          {problem !== null && (
            <Alert variant="destructive">
              <AlertDescription>{MESSAGES[problem]()}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" pending={pending}>
            {t.team_create_submit()}
          </Button>
        </form>
      </CenteredPanelContent>
    </CenteredPanel>
  );
}
