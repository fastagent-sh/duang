import { useMutation, useQuery } from "@tanstack/react-query";
import { RequestError } from "../lib/http";
import {
  approveDevice,
  type DeviceRequest,
  denyDevice,
  fetchDeviceRequest,
} from "./device-requests";

export type { DeviceRequest };

export type DeviceProblem =
  /** No request has this code. */
  | "unknown"
  | "expired"
  /** Someone else opened it first, or the team is not one of the person's. */
  | "not_yours"
  /** It was answered already. */
  | "answered"
  | "unreachable"
  | "failed";

function problemOf(error: unknown, answering = false): DeviceProblem {
  if (!(error instanceof RequestError)) return "failed";
  if (error.failure.kind === "unreachable") return "unreachable";
  if (error.failure.kind !== "refused") return "failed";
  if (error.failure.code === "expired_token") return "expired";
  if (error.failure.code === "access_denied") return "not_yours";
  if (error.failure.status === 400) return answering ? "answered" : "unknown";
  return "failed";
}

/**
 * The request a code names, as its person sees it. Asking is what binds it to them, so it is asked
 * once and never kept: what was seen a moment ago is not what is answered.
 */
export function useDeviceRequest(userCode: string): {
  deviceRequest: DeviceRequest | undefined;
  problem: DeviceProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: ["device", userCode],
    queryFn: () => fetchDeviceRequest(userCode),
    enabled: userCode !== "",
    gcTime: 0,
    retry: false,
  });
  return {
    deviceRequest: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

export type Answered = "approved" | "denied";

export function useAnswerDevice(userCode: string): {
  approve(teamId: string, then: (answered: Answered) => void): void;
  deny(then: (answered: Answered) => void): void;
  /** Something is being sent, which is no more to be pressed. */
  pending: boolean;
  /** The team being approved for, while that is sent. */
  approving: string | null;
  denying: boolean;
  problem: DeviceProblem | null;
} {
  const approval = useMutation({
    mutationFn: (teamId: string) => approveDevice(userCode, teamId),
  });
  const denial = useMutation({ mutationFn: () => denyDevice(userCode) });
  const failed = approval.error ?? denial.error;
  return {
    approve: (teamId, then) =>
      approval.mutate(teamId, { onSuccess: () => then("approved") }),
    deny: (then) =>
      denial.mutate(undefined, { onSuccess: () => then("denied") }),
    pending: approval.isPending || denial.isPending,
    approving: approval.isPending ? approval.variables : null,
    denying: denial.isPending,
    problem: failed === null ? null : problemOf(failed, true),
  };
}
