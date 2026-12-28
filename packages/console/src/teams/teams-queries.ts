import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RequestError } from "../lib/http";
import { createTeam, listTeams, type Team } from "./teams-requests";

export type { Team };

const TEAMS = ["teams"] as const;

export type TeamsProblem = "unreachable" | "failed";

/** The teams the person is in. `teams` is `undefined` until they are known or when they could not be. */
export function useTeams(): {
  teams: Team[] | undefined;
  problem: TeamsProblem | null;
  retry(): void;
} {
  const query = useQuery({ queryKey: TEAMS, queryFn: listTeams });
  return {
    teams: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

export type CreateTeamProblem = "name_invalid" | TeamsProblem;

export function useCreateTeam(): {
  createTeam(name: string, then: (team: Team) => void): void;
  pending: boolean;
  problem: CreateTeamProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: createTeam,
    // The list has the new team before anything goes to its page.
    onSuccess: () => client.invalidateQueries({ queryKey: TEAMS }),
  });
  return {
    createTeam: (name, then) =>
      mutation.mutate(name, { onSuccess: (team) => then(team) }),
    pending: mutation.isPending,
    problem: mutation.isError ? createProblemOf(mutation.error) : null,
  };
}

function problemOf(error: unknown): TeamsProblem {
  return error instanceof RequestError && error.failure.kind === "unreachable"
    ? "unreachable"
    : "failed";
}

function createProblemOf(error: unknown): CreateTeamProblem {
  if (
    error instanceof RequestError &&
    error.failure.kind === "refused" &&
    error.failure.status === 400
  )
    return "name_invalid";
  return problemOf(error);
}
