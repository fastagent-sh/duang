import type { Team as TeamAnswer, TeamList } from "@duang-ai/api/management";
import { assertNonEmpty, request } from "../lib/http";

export type Team = TeamAnswer;

export async function listTeams(): Promise<Team[]> {
  const found = await request<TeamList>({
    method: "GET",
    path: "/v1/teams",
  });
  return [...found.teams];
}

export async function createTeam(name: string): Promise<Team> {
  assertNonEmpty(name, "name");
  return request<Team>({
    method: "POST",
    path: "/v1/teams",
    body: { name },
  });
}
