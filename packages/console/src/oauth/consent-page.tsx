import {
  CenteredPanel,
  CenteredPanelContent,
  CenteredPanelDescription,
  CenteredPanelFooter,
  CenteredPanelHeader,
  CenteredPanelTitle,
} from "@duang-ai/ui/blocks/centered-panel";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button, buttonVariants } from "@duang-ai/ui/components/button";
import { useM } from "../i18n";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link, Navigate, useLocation } from "../shell/routing";
import { useTeams } from "../teams/teams-queries";
import { hostOf, leaveTo, publisherOf } from "./leave-to";
import { NotAnApproval } from "./not-an-approval";
import { oauthProblemMessage } from "./oauth-problems";
import { useAnswer, useConsentSubject } from "./oauth-queries";
import { signedQueryOf } from "./signed-query";

/**
 * Where a person approves an app for the team they chose, or refuses it. What is approved is what
 * this page says: the team is named, and the answer carries the team the page showed, so that a
 * team chosen in another tab since is not approved by this one.
 */
export function ConsentPage() {
  const { search } = useLocation();
  const t = useM();
  const params = new URLSearchParams(search);
  const oauthQuery = signedQueryOf(search);
  const { chosenTeam, client, problem, retry } = useConsentSubject(
    params.get("client_id") ?? "",
  );
  const teams = useTeams();
  const { answer, pending, answering, problem: trouble } = useAnswer();
  if (oauthQuery === undefined) return <NotAnApproval />;
  const host = hostOf(params.get("redirect_uri"));
  // A client named by the URL of its metadata document is vouched for by the site that publishes
  // it, which is the one thing about it that cannot be made up.
  const publisher = publisherOf(params.get("client_id"));

  if (problem !== null || teams.problem !== null)
    return (
      <main className="flex min-h-svh items-center justify-center p-4">
        <LoadFailure
          onRetry={() => {
            retry();
            teams.retry();
          }}
        >
          {problem === "refused"
            ? oauthProblemMessage("refused")
            : t.oauth_consent_load_failed()}
        </LoadFailure>
      </main>
    );
  if (
    chosenTeam === undefined ||
    client === undefined ||
    teams.teams === undefined
  )
    return (
      <main className="flex min-h-svh items-center justify-center p-4">
        <Loading />
      </main>
    );
  const team = teams.teams.find((one) => one.id === chosenTeam);
  // No team, or one the person is no longer in: the choice is made again.
  if (team === undefined)
    return <Navigate to={`/oauth/team${search}`} replace />;
  const name = client.name === "" ? t.oauth_consent_default_app() : client.name;

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <CenteredPanel>
        <CenteredPanelHeader>
          <CenteredPanelTitle>
            {t.oauth_consent_title({ name, teamName: team.name })}
          </CenteredPanelTitle>
          <CenteredPanelDescription>
            {host === undefined
              ? t.oauth_consent_description_no_host({ name })
              : t.oauth_consent_description_with_host({ name, host })}
          </CenteredPanelDescription>
        </CenteredPanelHeader>
        <CenteredPanelContent className="gap-3">
          {publisher !== undefined && (
            <p>{t.oauth_consent_published_by({ host: publisher })}</p>
          )}
          <p>
            {t.oauth_consent_scope_prefix()}
            <strong>{team.name}</strong>
            {t.oauth_consent_scope_suffix()}
          </p>
          <p className="text-muted-foreground">{t.oauth_consent_limits()}</p>
          {trouble !== null && (
            <Alert variant="destructive">
              <AlertDescription>
                {oauthProblemMessage(trouble)}
              </AlertDescription>
            </Alert>
          )}
        </CenteredPanelContent>
        <CenteredPanelFooter>
          <Button
            pending={answering === "approve"}
            disabled={pending}
            onClick={() => answer(true, team.id, oauthQuery, leaveTo)}
          >
            {t.oauth_consent_approve_for({ teamName: team.name })}
          </Button>
          <Button
            variant="outline"
            pending={answering === "deny"}
            disabled={pending}
            onClick={() => answer(false, team.id, oauthQuery, leaveTo)}
          >
            {t.common_deny()}
          </Button>
          <Link
            to={`/oauth/team${search}`}
            replace
            className={buttonVariants({ variant: "ghost" })}
          >
            {t.oauth_consent_choose_another_team()}
          </Link>
        </CenteredPanelFooter>
      </CenteredPanel>
    </main>
  );
}
