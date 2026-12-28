import type {
  CreatedTeamKey,
  KeyList,
  TeamKey as TeamKeyAnswer,
} from "@duang-ai/api/management";
import {
  assertNonEmpty,
  encodeSegment,
  request,
  requestDone,
} from "../lib/http";

export type TeamKey = TeamKeyAnswer;
export type CreatedKey = CreatedTeamKey;

export async function listKeys(teamId: string): Promise<TeamKey[]> {
  const found = await request<KeyList>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/keys`,
  });
  return [...found.keys];
}

export async function createKey(
  teamId: string,
  name: string,
): Promise<CreatedKey> {
  assertNonEmpty(name, "name");
  return request<CreatedKey>({
    method: "POST",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/keys`,
    body: { name },
  });
}

export async function renameKey(
  teamId: string,
  keyId: string,
  name: string,
): Promise<TeamKey> {
  assertNonEmpty(name, "name");
  return request<TeamKey>({
    method: "PATCH",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/keys/${encodeSegment(keyId, "key_id")}`,
    body: { name },
  });
}

export async function revokeKey(teamId: string, keyId: string): Promise<void> {
  return requestDone({
    method: "DELETE",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/keys/${encodeSegment(keyId, "key_id")}`,
  });
}
