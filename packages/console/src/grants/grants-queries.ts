import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RequestError } from "../lib/http";
import { POLL_MS } from "../lib/polling";
import { listGrants, revokeGrant, type TeamGrant } from "./grants-requests";

export type { TeamGrant };

const grantsOf = (teamId: string) => ["grants", teamId] as const;

export type GrantsProblem = "unreachable" | "failed";

function problemOf(error: unknown): GrantsProblem {
  return error instanceof RequestError && error.failure.kind === "unreachable"
    ? "unreachable"
    : "failed";
}

/**
 * The apps approved for a team. `grants` is `undefined` until they are known or when they could
 * not be. A page waiting for one to be approved polls: always, or only while there is none.
 */
export function useGrants(
  teamId: string,
  options: { poll?: boolean | "while-empty" } = {},
): {
  grants: TeamGrant[] | undefined;
  problem: GrantsProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: grantsOf(teamId),
    queryFn: () => listGrants(teamId),
    refetchInterval:
      options.poll === "while-empty"
        ? (found) => ((found.state.data?.length ?? 0) === 0 ? POLL_MS : false)
        : options.poll === true
          ? POLL_MS
          : false,
  });
  return {
    grants: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

export type GrantProblem =
  /** Not the person's own, and the person is not an owner. */
  | "forbidden"
  /** Someone has withdrawn it already. */
  | "gone"
  | GrantsProblem;

export function useRevokeGrant(teamId: string): {
  revokeGrant(grantId: string, then: () => void): void;
  pending: boolean;
  problem: GrantProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (grantId: string) => revokeGrant(teamId, grantId),
    onSettled: () => client.invalidateQueries({ queryKey: grantsOf(teamId) }),
  });
  const error = mutation.error;
  return {
    revokeGrant: (grantId, then) =>
      mutation.mutate(grantId, { onSuccess: then }),
    pending: mutation.isPending,
    problem: !mutation.isError
      ? null
      : error instanceof RequestError &&
          error.failure.kind === "refused" &&
          error.failure.status === 403
        ? "forbidden"
        : error instanceof RequestError &&
            error.failure.kind === "refused" &&
            error.failure.status === 404
          ? "gone"
          : problemOf(error),
  };
}
