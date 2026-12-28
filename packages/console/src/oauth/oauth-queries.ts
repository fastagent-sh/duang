import { useMutation, useQuery } from "@tanstack/react-query";
import { RequestError } from "../lib/http";
import { useBusyUntilLeft } from "../shell/use-busy-until-left";
import {
  answerAuthorization,
  type ClientInformation,
  chooseTeam,
  continueAuthorization,
  fetchChosenTeam,
  fetchClient,
} from "./oauth-requests";

export type { ClientInformation };

export type OAuthProblem = "unreachable" | "refused" | "failed";

function problemOf(error: unknown): OAuthProblem {
  if (error instanceof RequestError) {
    if (error.failure.kind === "unreachable") return "unreachable";
    // The request the client made is no longer good: it was changed, or it has expired.
    if (error.failure.kind === "refused") return "refused";
  }
  return "failed";
}

/** The team the person chose, and the client that is asking, for the page that asks them to approve. */
export function useConsentSubject(clientId: string): {
  chosenTeam: string | null | undefined;
  client: ClientInformation | undefined;
  problem: OAuthProblem | null;
  retry(): void;
} {
  const chosen = useQuery({
    queryKey: ["oauth", "chosen-team"],
    queryFn: fetchChosenTeam,
    // What was chosen a moment ago is what is asked about, and never what was kept.
    gcTime: 0,
  });
  const client = useQuery({
    queryKey: ["oauth", "client", clientId],
    queryFn: () => fetchClient(clientId),
    gcTime: 0,
  });
  const failed = chosen.error ?? client.error;
  return {
    chosenTeam: chosen.data,
    client: client.data,
    problem: failed === null ? null : problemOf(failed),
    retry: () => {
      void chosen.refetch();
      void client.refetch();
    },
  };
}

/** Chooses a team and goes on; the address the server sends the person to is given to `then`. */
export function useChooseTeam(): {
  choose(teamId: string, oauthQuery: string, then: (url: string) => void): void;
  pending: boolean;
  /** The team being chosen, while that is sent. */
  choosing: string | null;
  problem: OAuthProblem | null;
} {
  const mutation = useMutation({
    mutationFn: async (given: { teamId: string; oauthQuery: string }) => {
      await chooseTeam(given.teamId);
      return continueAuthorization(given.oauthQuery);
    },
  });
  const busy = useBusyUntilLeft(mutation);
  return {
    choose: (teamId, oauthQuery, then) =>
      mutation.mutate({ teamId, oauthQuery }, { onSuccess: then }),
    pending: busy,
    choosing: busy ? (mutation.variables?.teamId ?? null) : null,
    problem: mutation.isError ? problemOf(mutation.error) : null,
  };
}

/** Approves or denies; the address of the client, to send the person back to, is given to `then`. */
export function useAnswer(): {
  answer(
    accept: boolean,
    teamId: string,
    oauthQuery: string,
    then: (url: string) => void,
  ): void;
  pending: boolean;
  /** Which answer is being sent. */
  answering: "approve" | "deny" | null;
  problem: OAuthProblem | null;
} {
  const mutation = useMutation({
    mutationFn: (given: {
      accept: boolean;
      teamId: string;
      oauthQuery: string;
    }) => answerAuthorization(given.accept, given.teamId, given.oauthQuery),
  });
  const busy = useBusyUntilLeft(mutation);
  return {
    answer: (accept, teamId, oauthQuery, then) =>
      mutation.mutate({ accept, teamId, oauthQuery }, { onSuccess: then }),
    pending: busy,
    answering: !busy ? null : mutation.variables?.accept ? "approve" : "deny",
    problem: mutation.isError ? problemOf(mutation.error) : null,
  };
}
