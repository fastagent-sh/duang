import type {
  CallDetail as CallDetailAnswer,
  CallList,
  CallResult as CallResultAnswer,
  CallSummary as CallSummaryAnswer,
  TeamActivity,
} from "@duang-ai/api/management";
import {
  assertLength,
  assertSafeActionUrl,
  encodeSegment,
  request,
} from "../lib/http";

export type CallSummary = CallSummaryAnswer;
export type CallResult = CallResultAnswer;
export type CallDetail = CallDetailAnswer;
export type Calls = CallList;

/** How many calls one request asks for. */
export const PAGE = 50;

/** One page of the team's calls, newest first: the first, or the one after `cursor`. */
export async function listCalls(
  teamId: string,
  cursor: string | undefined,
): Promise<Calls> {
  const query = new URLSearchParams({ limit: String(PAGE) });
  if (cursor !== undefined) {
    assertLength(cursor, 1, 4096, "cursor");
    query.set("cursor", cursor);
  }
  const listed = await request<Calls>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/calls?${query}`,
  });
  for (const call of listed.calls) {
    if (call.state === "needs_user_action") {
      assertSafeActionUrl(call.user_action.url, 200);
    }
  }
  return listed;
}

/** One of the team's calls, with what the provider returned while that is kept, and when it happened. */
export async function getCall(
  teamId: string,
  callId: string,
): Promise<CallDetail> {
  const detail = await request<CallDetail>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/calls/${encodeSegment(callId, "call_id")}`,
  });
  if (detail.result.state === "needs_user_action") {
    assertSafeActionUrl(detail.result.user_action.url, 200);
  }
  return detail;
}

export function getTeamActivity(teamId: string) {
  return request<TeamActivity>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/activity`,
  });
}
