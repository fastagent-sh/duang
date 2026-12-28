import {
  CenteredPanel,
  CenteredPanelContent,
  CenteredPanelDescription,
  CenteredPanelHeader,
  CenteredPanelTitle,
} from "@duang-ai/ui/blocks/centered-panel";
import { Alert, AlertDescription } from "@duang-ai/ui/components/alert";
import { Button, buttonVariants } from "@duang-ai/ui/components/button";
import { useM } from "../i18n";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link, useLocation } from "../shell/routing";
import { useTeams } from "../teams/teams-queries";
import { hostOf, leaveTo } from "./leave-to";
import { NotAnApproval } from "./not-an-approval";
import { oauthProblemMessage } from "./oauth-problems";
import { useChooseTeam } from "./oauth-queries";
import { signedQueryOf } from "./signed-query";

/**
 * Where a person chooses the team an app is to act for, before they are asked to approve it. It is
 * always asked, whichever team they had open, and with one team as with many.
 */
export function ChooseTeamPage() {
  const { search } = useLocation();
  const t = useM();
  const oauthQuery = signedQueryOf(search);
  const params = new URLSearchParams(search);
  const { teams, problem, retry } = useTeams();
  const { choose, pending, choosing, problem: trouble } = useChooseTeam();
  if (oauthQuery === undefined) return <NotAnApproval />;
  const host = hostOf(params.get("redirect_uri"));

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <CenteredPanel>
        <CenteredPanelHeader>
          <CenteredPanelTitle>{t.oauth_choose_team_title()}</CenteredPanelTitle>
          <CenteredPanelDescription>
            {host === undefined
              ? t.oauth_choose_team_description_no_host()
              : t.oauth_choose_team_description_with_host({ host })}
          </CenteredPanelDescription>
        </CenteredPanelHeader>
        <CenteredPanelContent className="gap-3">
          {problem !== null ? (
            <LoadFailure onRetry={retry}>
              {t.common_teams_load_failed()}
            </LoadFailure>
          ) : teams === undefined ? (
            <Loading />
          ) : teams.length === 0 ? (
            <>
              <p className="text-sm text-muted-foreground">
                {t.oauth_choose_team_empty()}
              </p>
              <Link to="/welcome" className={buttonVariants()}>
                {t.common_create_team()}
              </Link>
            </>
          ) : (
            teams.map((team) => (
              <Button
                key={team.id}
                variant="outline"
                pending={choosing === team.id}
                disabled={pending}
                onClick={() => choose(team.id, oauthQuery, leaveTo)}
              >
                {team.name}
              </Button>
            ))
          )}
          {trouble !== null && (
            <Alert variant="destructive">
              <AlertDescription>
                {oauthProblemMessage(trouble)}
              </AlertDescription>
            </Alert>
          )}
        </CenteredPanelContent>
      </CenteredPanel>
    </main>
  );
}
