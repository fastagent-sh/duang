import { isRecord, RequestError, request, requestDone } from "../lib/http";

/** Where the server sends the person next. It is the server's own page or the client's, as it says. */
async function redirected(
  options: Parameters<typeof request>[0],
): Promise<string> {
  const raw = await request<unknown>(options);
  if (!isRecord(raw) || typeof raw.url !== "string") {
    throw new RequestError({ kind: "unexpected" });
  }
  return raw.url;
}

/** The team the person chose most recently, in this browser's session; null when none. */
export async function fetchChosenTeam(): Promise<string | null> {
  const raw = await request<unknown>({
    method: "GET",
    path: "/api/auth/get-session",
  });
  if (raw === null) return null;
  if (!isRecord(raw) || !isRecord(raw.session)) {
    throw new RequestError({ kind: "unexpected" });
  }
  const active = raw.session.activeOrganizationId;
  if (active !== undefined && active !== null && typeof active !== "string") {
    throw new RequestError({ kind: "unexpected" });
  }
  return active ?? null;
}

export interface ClientInformation {
  /** As the client named itself, which anyone could have chosen. */
  readonly name: string;
}

export async function fetchClient(
  clientId: string,
): Promise<ClientInformation> {
  const raw = await request<unknown>({
    method: "GET",
    path: `/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`,
  });
  if (
    !isRecord(raw) ||
    (raw.client_name !== undefined &&
      raw.client_name !== null &&
      typeof raw.client_name !== "string")
  ) {
    throw new RequestError({ kind: "unexpected" });
  }
  return { name: raw.client_name ?? "" };
}

export function chooseTeam(teamId: string): Promise<void> {
  return requestDone({
    method: "POST",
    path: "/api/auth/oauth2/choose-team",
    body: { team_id: teamId },
  });
}

/** Goes on from the choice of a team; gives the address the server sends the person to. */
export function continueAuthorization(oauthQuery: string): Promise<string> {
  return redirected({
    method: "POST",
    path: "/api/auth/oauth2/continue",
    body: { postLogin: true, oauth_query: oauthQuery },
  });
}

/** The person's answer; gives the address of the client, which the page sends them back to. */
export function answerAuthorization(
  accept: boolean,
  teamId: string,
  oauthQuery: string,
): Promise<string> {
  return redirected({
    method: "POST",
    path: "/api/auth/oauth2/consent",
    body: { accept, team_id: teamId, oauth_query: oauthQuery },
  });
}
