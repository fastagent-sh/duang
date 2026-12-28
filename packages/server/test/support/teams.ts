import type { Harness, Person } from "./harness";

export async function json<T = Record<string, unknown>>(
  response: Response,
): Promise<T> {
  return (await response.json()) as T;
}

async function expectStatus(response: Response, status: number, what: string) {
  if (response.status !== status)
    throw new Error(`${what} returned ${response.status}`);
  return response;
}

export async function startTeam(
  h: Harness,
  owner: Person,
  name = "Team",
): Promise<string> {
  const response = await expectStatus(
    await h.post("/v1/teams", { name }, { cookie: owner.cookie }),
    201,
    "Creating a team",
  );
  return (await json<{ id: string }>(response)).id;
}

/** Invites someone new, has them accept, and returns them with their membership id. */
export async function addMember(
  h: Harness,
  teamId: string,
  owner: Person,
  role: "owner" | "member" = "member",
): Promise<{ person: Person; memberId: string }> {
  const person = await h.person();
  const invited = await expectStatus(
    await h.post(
      `/v1/teams/${teamId}/invitations`,
      { email: person.email, role },
      { cookie: owner.cookie },
    ),
    201,
    "Inviting",
  );
  const { id } = await json<{ id: string }>(invited);
  await expectStatus(
    await h.post(`/v1/invitations/${id}/accept`, {}, { cookie: person.cookie }),
    200,
    "Accepting",
  );
  return { person, memberId: await memberIdOf(h, teamId, owner, person) };
}

export async function memberIdOf(
  h: Harness,
  teamId: string,
  asked: Person,
  of: Person,
): Promise<string> {
  const response = await h.get(`/v1/teams/${teamId}/members`, {
    cookie: asked.cookie,
  });
  const { members } = await json<{
    members: { id: string; user: { id: string } }[];
  }>(response);
  const found = members.find((candidate) => candidate.user.id === of.id);
  if (!found) throw new Error("The person is not a member");
  return found.id;
}

/** Creates a key as the given person and returns it with its plaintext. */
export async function makeKey(
  h: Harness,
  teamId: string,
  by: Person,
  name = "agent",
): Promise<{ id: string; key: string }> {
  const response = await expectStatus(
    await h.post(`/v1/teams/${teamId}/keys`, { name }, { cookie: by.cookie }),
    201,
    "Creating a key",
  );
  return json<{ id: string; key: string }>(response);
}
