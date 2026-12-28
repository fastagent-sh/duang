import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { RequestError } from "../lib/http";
import { POLL_MS } from "../lib/polling";
import {
  type CallDetail,
  type CallResult,
  type CallSummary,
  getCall,
  listCalls,
} from "./calls-requests";

export type { CallDetail, CallResult, CallSummary };

export type CallsProblem = "unreachable" | "failed";

/**
 * The team's calls, newest first, a page at a time. `calls` is `undefined` until they are known
 * or when they could not be.
 */
export function useCalls(
  teamId: string,
  options: { pollUntilFirst?: boolean } = {},
): {
  calls: CallSummary[] | undefined;
  pageCount: number;
  more: boolean;
  loadMore(): void;
  loadingMore: boolean;
  loadMoreProblem: CallsProblem | null;
  refresh(): void;
  refreshing: boolean;
  problem: CallsProblem | null;
} {
  const query = useInfiniteQuery({
    queryKey: ["calls", teamId],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => listCalls(teamId, pageParam),
    getNextPageParam: (last) => last.next ?? undefined,
    // A team that is waiting for its first call is looking at the page for it.
    refetchInterval: (current) =>
      options.pollUntilFirst === true &&
      current.state.data?.pages.every((page) => page.calls.length === 0) ===
        true
        ? POLL_MS
        : false,
  });
  const errorKind: CallsProblem | null = query.isError
    ? query.error instanceof RequestError &&
      query.error.failure.kind === "unreachable"
      ? "unreachable"
      : "failed"
    : null;
  return {
    calls: query.data?.pages.flatMap((page) => page.calls),
    pageCount: query.data?.pages.length ?? 0,
    more: query.hasNextPage,
    loadMore: () => void query.fetchNextPage(),
    loadingMore: query.isFetchingNextPage,
    loadMoreProblem: query.isFetchNextPageError ? errorKind : null,
    refresh: () => void query.refetch(),
    refreshing: query.isRefetching && !query.isFetchingNextPage,
    problem: query.data === undefined ? errorKind : null,
  };
}

export type CallProblem =
  /** There is no such call among the team's. */
  "missing" | "unreachable" | "failed";

/** One call, whole, and when it happened. `call` is `undefined` until it is known or when it could not be. */
export function useCall(
  teamId: string,
  callId: string,
): {
  call: CallResult | undefined;
  /** Who made it. */
  caller: CallDetail["caller"] | undefined;
  /** What the server answered, whole and as it came. */
  raw: CallDetail | undefined;
  /** When it was received and when it ended; not yet ended, while it is carried out. */
  times: { created_at: string; finished_at?: string } | undefined;
  problem: CallProblem | null;
  refresh(): void;
} {
  const query = useQuery({
    queryKey: ["call", teamId, callId],
    queryFn: () => getCall(teamId, callId),
  });
  const failure =
    query.error instanceof RequestError ? query.error.failure : null;
  return {
    call: query.data?.result,
    caller: query.data?.caller,
    raw: query.data,
    times:
      query.data === undefined
        ? undefined
        : {
            created_at: query.data.created_at,
            ...(query.data.finished_at === undefined
              ? {}
              : { finished_at: query.data.finished_at }),
          },
    problem: !query.isError
      ? null
      : failure?.kind === "refused" && failure.status === 404
        ? "missing"
        : failure?.kind === "unreachable"
          ? "unreachable"
          : "failed",
    refresh: () => void query.refetch(),
  };
}
