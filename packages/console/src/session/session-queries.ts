import {
  MutationCache,
  QueryCache,
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { isUnauthenticated, RequestError } from "../lib/http";
import { leaveTo } from "../oauth/leave-to";
import { useBusyUntilLeft } from "../shell/use-busy-until-left";
import { useActiveTeam } from "../teams/active-team-store";
import {
  fetchSession,
  type Session,
  signIn,
  signOut,
} from "./session-requests";

const SESSION = ["session"] as const;

/**
 * The cache every page shares. A request the server refuses for want of a session means the
 * session has ended, so nobody is signed in any more, wherever the request came from.
 */
export function createQueryClient(): QueryClient {
  const ended = (error: unknown) => {
    if (isUnauthenticated(error)) client.setQueryData(SESSION, null);
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: ended }),
    mutationCache: new MutationCache({ onError: ended }),
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
  return client;
}

/**
 * `session` is `undefined` while it is being found out, or when it could not be, and `null` when
 * nobody is signed in.
 */
export function useSession(): {
  session: Session | null | undefined;
  problem: "unreachable" | "failed" | null;
  retry(): void;
} {
  const query = useQuery({ queryKey: SESSION, queryFn: fetchSession });
  return {
    session: query.data,
    problem: query.isError
      ? query.error instanceof RequestError &&
        query.error.failure.kind === "unreachable"
        ? "unreachable"
        : "failed"
      : null,
    retry: () => void query.refetch(),
  };
}

export type SignInProblem =
  | "wrong_credentials"
  | "blocked"
  | "too_many_attempts"
  | "unreachable"
  | "failed";

function problemOf(error: unknown): SignInProblem {
  if (!(error instanceof RequestError)) return "failed";
  const { failure } = error;
  if (failure.kind === "unreachable") return "unreachable";
  if (failure.kind === "refused") {
    if (failure.status === 429) return "too_many_attempts";
    if (failure.status === 403) return "blocked";
    if (failure.status === 401 || failure.status === 400)
      return "wrong_credentials";
  }
  return "failed";
}

export function useSignIn(): {
  signIn(email: string, password: string, oauthQuery?: string): void;
  pending: boolean;
  problem: SignInProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (given: {
      email: string;
      password: string;
      oauthQuery?: string;
    }) => signIn(given.email, given.password, given.oauthQuery),
    onSuccess: (next) => {
      // Signing in for an app goes on to what the app asked of the person, not to the console.
      if (next !== undefined) leaveTo(next);
      else return client.invalidateQueries({ queryKey: SESSION });
    },
  });
  const busy = useBusyUntilLeft(mutation);
  return {
    signIn: (email, password, oauthQuery) =>
      mutation.mutate({
        email,
        password,
        ...(oauthQuery === undefined ? {} : { oauthQuery }),
      }),
    pending: busy,
    problem: mutation.isError ? problemOf(mutation.error) : null,
  };
}

export function useSignOut(): { signOut(): void; pending: boolean } {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: signOut,
    // Whatever was kept belonged to the person who left.
    onSuccess: () => {
      client.removeQueries({
        predicate: (query) => query.queryKey[0] !== SESSION[0],
      });
      client.setQueryData(SESSION, null);
      useActiveTeam.getState().forget();
    },
  });
  return { signOut: () => mutation.mutate(), pending: mutation.isPending };
}
