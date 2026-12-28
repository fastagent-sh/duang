import { buttonVariants } from "@duang-ai/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@duang-ai/ui/components/empty";
import { Users } from "lucide-react";
import { createContext, Fragment, useContext, useEffect } from "react";
import { useM } from "../i18n";
import { LoadFailure } from "../shell/load-failure";
import { Loading } from "../shell/loading";
import { Link, Outlet, useParams } from "../shell/routing";
import { useActiveTeam } from "./active-team-store";
import { type Team, useTeams } from "./teams-queries";

const TeamContext = createContext<Team | null>(null);

/** The team of the address, for the pages inside it. They are shown only once it is known. */
export function useTeam(): Team {
  const team = useContext(TeamContext);
  if (team === null) {
    throw new Error("useTeam must be called inside TeamLayout");
  }
  return team;
}

/** What a team's pages have in common: the team must be one the person is in. */
export function TeamLayout() {
  const { teamId } = useParams();
  const t = useM();
  const { teams, problem, retry } = useTeams();
  const remember = useActiveTeam((state) => state.remember);
  const team = teams?.find((one) => one.id === teamId);

  useEffect(() => {
    if (team !== undefined) remember(team.id);
  }, [team, remember]);

  if (problem !== null)
    return (
      <LoadFailure onRetry={retry}>{t.common_teams_load_failed()}</LoadFailure>
    );
  if (teams === undefined) return <Loading />;
  if (team === undefined)
    return (
      <Empty className="bg-transparent">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Users />
          </EmptyMedia>
          <EmptyTitle>{t.team_not_found_title()}</EmptyTitle>
          <EmptyDescription>{t.team_not_found_description()}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link className={buttonVariants({ variant: "outline" })} to="/">
            {t.common_go_to_teams()}
          </Link>
        </EmptyContent>
      </Empty>
    );
  return (
    <TeamContext.Provider value={team}>
      <Fragment key={team.id}>
        <Outlet />
      </Fragment>
    </TeamContext.Provider>
  );
}
