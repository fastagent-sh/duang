import {
  CenteredPanel,
  CenteredPanelContent,
  CenteredPanelDescription,
  CenteredPanelHeader,
  CenteredPanelTitle,
} from "@duang-ai/ui/blocks/centered-panel";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button, buttonVariants } from "@duang-ai/ui/components/button";
import { useConsoleOptions } from "../console-options";
import { useM } from "../i18n";
import { formatDay } from "../lib/dates";
import { withNext } from "../lib/return-path";
import { useSession, useSignOut } from "../session/session-queries";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link, useNavigate, useParams } from "../shell/routing";
import { offerProblemMessage } from "./member-problems";
import {
  useAcceptInvitation,
  useInvitationOffer,
  useInvitationPreview,
  useRejectInvitation,
} from "./members-queries";

/** Where a person who was invited, and followed the link, joins or declines the team. */
export function AcceptInvitationPage() {
  const { invitationId = "" } = useParams();
  const t = useM();
  const { session, problem, retry } = useSession();

  if (problem !== null) {
    return (
      <main className="flex min-h-svh items-center justify-center p-4">
        <div className="w-full max-w-md">
          <LoadFailure onRetry={retry}>
            {problem === "unreachable"
              ? t.common_server_unreachable()
              : t.session_check_failed()}
          </LoadFailure>
        </div>
      </main>
    );
  }

  if (session === undefined) {
    return (
      <main className="flex min-h-svh items-center justify-center p-4">
        <Loading />
      </main>
    );
  }

  if (session === null) {
    return <SignedOutInvitation invitationId={invitationId} />;
  }

  return (
    <SignedInInvitation
      invitationId={invitationId}
      signedInEmail={session.user.email}
    />
  );
}

function SignedOutInvitation({ invitationId }: { invitationId: string }) {
  const t = useM();
  const { signUpPath } = useConsoleOptions();
  const { preview, problem, retry } = useInvitationPreview(invitationId, true);
  const invitationPath = `/invitations/${encodeURIComponent(invitationId)}`;
  const signInTo = withNext("/sign-in", invitationPath);
  const signUpTo =
    signUpPath === undefined ? undefined : withNext(signUpPath, invitationPath);

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      {preview === undefined && problem === null ? (
        <Loading />
      ) : (
        <CenteredPanel>
          <CenteredPanelHeader>
            <CenteredPanelTitle>
              {preview === undefined
                ? t.invite_join_team_fallback()
                : t.invite_join_team_named({ teamName: preview.team.name })}
            </CenteredPanelTitle>
            {preview !== undefined && (
              <CenteredPanelDescription>
                {signUpTo !== undefined
                  ? t.invite_signed_out_desc_with_signup({
                      teamName: preview.team.name,
                      role:
                        preview.role === "owner"
                          ? t.invite_role_phrase_owner()
                          : t.invite_role_phrase_member(),
                      expiresAt: formatDay(preview.expires_at),
                    })
                  : t.invite_signed_out_desc_signin_only({
                      teamName: preview.team.name,
                      role:
                        preview.role === "owner"
                          ? t.invite_role_phrase_owner()
                          : t.invite_role_phrase_member(),
                      expiresAt: formatDay(preview.expires_at),
                    })}
              </CenteredPanelDescription>
            )}
          </CenteredPanelHeader>
          <CenteredPanelContent className="justify-items-start gap-3">
            {problem !== null && (
              <Alert variant="destructive">
                <AlertDescription>
                  {offerProblemMessage(problem)}
                </AlertDescription>
              </Alert>
            )}
            {preview !== undefined && (
              <div className="flex flex-wrap gap-2">
                {signUpTo !== undefined ? (
                  <>
                    <Link className={buttonVariants()} to={signUpTo}>
                      {t.invite_create_account()}
                    </Link>
                    <Link
                      className={buttonVariants({ variant: "outline" })}
                      to={signInTo}
                    >
                      {t.common_sign_in()}
                    </Link>
                  </>
                ) : (
                  <Link className={buttonVariants()} to={signInTo}>
                    {t.common_sign_in()}
                  </Link>
                )}
              </div>
            )}
            {problem === "unreachable" ||
            problem === "failed" ||
            problem === "too_many_requests" ? (
              <Button variant="outline" onClick={retry}>
                {t.common_retry()}
              </Button>
            ) : problem === "missing" ? (
              <Link
                className={buttonVariants({ variant: "outline" })}
                to="/sign-in"
              >
                {t.invite_go_to_sign_in()}
              </Link>
            ) : null}
          </CenteredPanelContent>
        </CenteredPanel>
      )}
    </main>
  );
}

function SignedInInvitation({
  invitationId,
  signedInEmail,
}: {
  invitationId: string;
  signedInEmail: string;
}) {
  const t = useM();
  const navigate = useNavigate();
  const { signOut, pending: signingOut } = useSignOut();
  const { offer, problem, retry } = useInvitationOffer(invitationId, true);
  const accepting = useAcceptInvitation(invitationId);
  const rejecting = useRejectInvitation(invitationId);
  const trouble = problem ?? accepting.problem ?? rejecting.problem;
  const busy = accepting.pending || rejecting.pending;

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      {offer === undefined && trouble === null ? (
        <Loading />
      ) : (
        <CenteredPanel>
          <CenteredPanelHeader>
            <CenteredPanelTitle>
              {offer === undefined
                ? t.invite_join_team_fallback()
                : t.invite_join_team_named({ teamName: offer.team.name })}
            </CenteredPanelTitle>
            {offer !== undefined && (
              <CenteredPanelDescription>
                {t.invite_signed_in_desc({
                  inviterName: offer.inviter.name,
                  teamName: offer.team.name,
                  role:
                    offer.role === "owner"
                      ? t.invite_role_phrase_owner()
                      : t.invite_role_phrase_member(),
                  expiresAt: formatDay(offer.expires_at),
                })}
              </CenteredPanelDescription>
            )}
          </CenteredPanelHeader>
          <CenteredPanelContent className="justify-items-start gap-3">
            {trouble !== null && (
              <Alert variant="destructive">
                <AlertDescription>
                  {trouble === "not_for_you" || trouble === "email_not_verified"
                    ? t.invite_signed_in_as_prefix({
                        email: signedInEmail,
                        reason: offerProblemMessage(trouble),
                      })
                    : offerProblemMessage(trouble)}
                </AlertDescription>
              </Alert>
            )}
            {offer !== undefined && (
              <div className="flex flex-wrap gap-2">
                <Button
                  pending={accepting.pending}
                  disabled={busy}
                  onClick={() =>
                    accepting.accept((teamId) => navigate(`/teams/${teamId}`))
                  }
                >
                  {t.invite_accept_action()}
                </Button>
                <Button
                  variant="outline"
                  pending={rejecting.pending}
                  disabled={busy}
                  onClick={() => rejecting.reject(() => navigate("/"))}
                >
                  {t.common_decline()}
                </Button>
              </div>
            )}
            {problem === "unreachable" || problem === "failed" ? (
              <Button variant="outline" onClick={retry}>
                {t.common_retry()}
              </Button>
            ) : problem === "not_for_you" ||
              problem === "email_not_verified" ? (
              <Button variant="outline" pending={signingOut} onClick={signOut}>
                {t.invite_switch_account()}
              </Button>
            ) : problem === "missing" ? (
              <Link className={buttonVariants({ variant: "outline" })} to="/">
                {t.common_go_to_teams()}
              </Link>
            ) : null}
          </CenteredPanelContent>
        </CenteredPanel>
      )}
    </main>
  );
}
