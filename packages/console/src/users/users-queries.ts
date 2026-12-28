import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { RequestError } from "../lib/http";
import {
  ban,
  createUser,
  listUsers,
  removeUser,
  resetPassword,
  setAdministrator,
  signOutEverywhere,
  type User,
  unban,
} from "./users-requests";

export type { User };

const USERS = ["users"] as const;

export type UsersProblem = "forbidden" | "unreachable" | "failed";

/**
 * The people who can sign in, newest first, whose email contains `search`. They come a page at a
 * time; while another search is being answered the last one stays. `users` is `undefined` until
 * they are known or when they could not be.
 */
export function useUsers(search: string): {
  users: User[] | undefined;
  total: number;
  more: boolean;
  loadMore(): void;
  loadingMore: boolean;
  problem: UsersProblem | null;
  retry(): void;
} {
  const query = useInfiniteQuery({
    queryKey: [...USERS, search],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => listUsers(search, pageParam),
    getNextPageParam: (last, all) => {
      const had = all.reduce((sum, page) => sum + page.users.length, 0);
      return last.users.length > 0 && had < last.total ? had : undefined;
    },
    placeholderData: keepPreviousData,
  });
  const last = query.data?.pages.at(-1);
  return {
    users: query.data?.pages.flatMap((page) => page.users),
    total: last?.total ?? 0,
    more: query.hasNextPage,
    loadMore: () => void query.fetchNextPage(),
    loadingMore: query.isFetchingNextPage,
    problem: query.isError ? problemOfList(query.error) : null,
    retry: () => void query.refetch(),
  };
}

export type CreateUserProblem =
  | "email_invalid"
  | "email_taken"
  | "password_too_short"
  | "password_too_long"
  | "forbidden"
  | "unreachable"
  | "failed";

export function useCreateUser(): {
  createUser(
    email: string,
    name: string,
    password: string,
    then: () => void,
  ): void;
  pending: boolean;
  problem: CreateUserProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (given: { email: string; name: string; password: string }) =>
      createUser(given.email, given.name, given.password),
    onSettled: () => client.invalidateQueries({ queryKey: USERS }),
  });
  return {
    createUser: (email, name, password, then) =>
      mutation.mutate({ email, name, password }, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfCreate(mutation.error) : null,
  };
}

export type UserAction =
  | "make_administrator"
  | "remove_administrator"
  | "unban"
  | "ban"
  | "sign_out"
  | "remove";

const ACTIONS: Record<UserAction, (userId: string) => Promise<void>> = {
  make_administrator: (userId) => setAdministrator(userId, true),
  remove_administrator: (userId) => setAdministrator(userId, false),
  unban,
  ban,
  sign_out: signOutEverywhere,
  remove: removeUser,
};

export type UserProblem =
  /** The person looking is not an administrator, or not any longer. */
  | "forbidden"
  /** The person is not there any more. */
  | "gone"
  /** Removing them would leave a team without an owner. */
  | "last_owner"
  | "unreachable"
  | "failed";

/** Does something to a person who can sign in. */
export function useUserAction(): {
  act(action: UserAction, userId: string, then?: () => void): void;
  pending: boolean;
  problem: UserProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (what: { action: UserAction; userId: string }) =>
      ACTIONS[what.action](what.userId),
    onSettled: () => client.invalidateQueries({ queryKey: USERS }),
  });
  return {
    act: (action, userId, then) =>
      mutation.mutate(
        { action, userId },
        then === undefined ? undefined : { onSuccess: then },
      ),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfUser(mutation.error) : null,
  };
}

export type PasswordProblem =
  | "password_too_short"
  | "password_too_long"
  | "forbidden"
  | "gone"
  | "unreachable"
  | "failed";

export function useResetPassword(): {
  reset(userId: string, password: string, then: () => void): void;
  pending: boolean;
  problem: PasswordProblem | null;
} {
  const mutation = useMutation({
    mutationFn: (given: { userId: string; password: string }) =>
      resetPassword(given.userId, given.password),
  });
  return {
    reset: (userId, password, then) =>
      mutation.mutate({ userId, password }, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfPassword(mutation.error) : null,
  };
}

function refusalOf(
  error: unknown,
): { status: number; code: string | undefined } | undefined {
  return error instanceof RequestError && error.failure.kind === "refused"
    ? { status: error.failure.status, code: error.failure.code }
    : undefined;
}

function unreachable(error: unknown): boolean {
  return error instanceof RequestError && error.failure.kind === "unreachable";
}

function problemOfList(error: unknown): UsersProblem {
  if (refusalOf(error)?.status === 403) return "forbidden";
  return unreachable(error) ? "unreachable" : "failed";
}

function problemOfUser(error: unknown): UserProblem {
  const refused = refusalOf(error);
  if (refused?.code === "last_owner") return "last_owner";
  if (refused?.status === 403) return "forbidden";
  if (refused?.status === 404) return "gone";
  return unreachable(error) ? "unreachable" : "failed";
}

function problemOfPassword(error: unknown): PasswordProblem {
  const refused = refusalOf(error);
  if (refused?.code === "PASSWORD_TOO_SHORT") return "password_too_short";
  if (refused?.code === "PASSWORD_TOO_LONG") return "password_too_long";
  if (refused?.status === 403) return "forbidden";
  if (refused?.status === 404) return "gone";
  return unreachable(error) ? "unreachable" : "failed";
}

function problemOfCreate(error: unknown): CreateUserProblem {
  const refused = refusalOf(error);
  if (refused?.code === "INVALID_EMAIL") return "email_invalid";
  if (refused?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL")
    return "email_taken";
  if (refused?.code === "PASSWORD_TOO_SHORT") return "password_too_short";
  if (refused?.code === "PASSWORD_TOO_LONG") return "password_too_long";
  if (refused?.status === 403) return "forbidden";
  return unreachable(error) ? "unreachable" : "failed";
}
