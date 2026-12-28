import { useM } from "../i18n";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Navigate } from "../shell/routing";
import { useActiveTeam } from "./active-team-store";
import { useTeams } from "./teams-queries";

/** The address of the app itself: the team the person had open, or one, or the way to start one. */
export function TeamRedirectPage() {
  const t = useM();
  const { teams, problem, retry } = useTeams();
  const remembered = useActiveTeam((state) => state.teamId);
  if (problem !== null)
    return (
      <LoadFailure onRetry={retry}>{t.common_teams_load_failed()}</LoadFailure>
    );
  if (teams === undefined) return <Loading />;
  const team = teams.find((one) => one.id === remembered) ?? teams[0];
  return <Navigate to={team ? `/teams/${team.id}` : "/welcome"} replace />;
}
