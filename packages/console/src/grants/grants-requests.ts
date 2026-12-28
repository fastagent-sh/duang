import type {
  GrantList,
  TeamGrant as TeamGrantAnswer,
} from "@duang-ai/api/management";
import { encodeSegment, request, requestDone } from "../lib/http";

export type TeamGrant = TeamGrantAnswer;

export async function listGrants(teamId: string): Promise<TeamGrant[]> {
  const found = await request<GrantList>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/grants`,
  });
  return [...found.grants];
}

export async function revokeGrant(
  teamId: string,
  grantId: string,
): Promise<void> {
  return requestDone({
    method: "DELETE",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/grants/${encodeSegment(grantId, "grant_id")}`,
  });
}
