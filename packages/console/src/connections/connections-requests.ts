import type {
  ApprovalAnswer,
  ConnectableProvider,
  ConnectableProviderList,
  Connection as ConnectionAnswer,
  ConnectionApproval,
  ConnectionLinkPage,
  ConnectionList,
  OpenedApproval,
  OpenedLink,
  TeamOAuthApp,
} from "@duang-ai/api/management";
import { assertLength, encodeSegment, request, requestDone } from "../lib/http";

export type Connection = ConnectionAnswer;
export type {
  ApprovalAnswer,
  ConnectableProvider,
  ConnectionApproval,
  ConnectionLinkPage,
  TeamOAuthApp,
};

export async function listConnections(teamId: string): Promise<Connection[]> {
  const found = await request<ConnectionList>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/connections`,
  });
  return [...found.connections];
}

export async function renameConnection(
  teamId: string,
  connectionId: string,
  name: string,
): Promise<Connection> {
  assertLength(name, 1, 64, "name");
  return request<Connection>({
    method: "PATCH",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/connections/${encodeSegment(connectionId, "connection_id")}`,
    body: { name },
  });
}

export async function makeDefaultConnection(
  teamId: string,
  connectionId: string,
): Promise<Connection> {
  return request<Connection>({
    method: "PATCH",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/connections/${encodeSegment(connectionId, "connection_id")}`,
    body: { default: true },
  });
}

export async function deleteConnection(
  teamId: string,
  connectionId: string,
): Promise<void> {
  return requestDone({
    method: "DELETE",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/connections/${encodeSegment(connectionId, "connection_id")}`,
  });
}

export async function listConnectableProviders(
  teamId: string,
): Promise<ConnectableProvider[]> {
  const found = await request<ConnectableProviderList>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/connectable-providers`,
  });
  return [...found.providers];
}

/** Opens a link for the provider, or to repair one of its connections, and gives its token, which is what the page of the link is at. */
export async function openConnectionLink(
  teamId: string,
  provider: string,
  repairs?: string,
): Promise<string> {
  assertLength(provider, 1, 64, "provider");
  if (repairs !== undefined) assertLength(repairs, 1, 64, "repairs");
  const opened = await request<OpenedLink>({
    method: "POST",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/connection-links`,
    body: repairs === undefined ? { provider } : { provider, repairs },
  });
  return opened.url.slice(opened.url.lastIndexOf("/") + 1);
}

export async function describeConnectionLink(
  token: string,
): Promise<ConnectionLinkPage> {
  return request<ConnectionLinkPage>({
    method: "GET",
    path: `/v1/connection-links/${encodeSegment(token, "token")}`,
  });
}

export async function completeConnectionLink(
  token: string,
  given: { secret: Record<string, string>; name?: string },
): Promise<Connection> {
  if (given.name !== undefined) assertLength(given.name, 1, 64, "name");
  return request<Connection>({
    method: "POST",
    path: `/v1/connection-links/${encodeSegment(token, "token")}/api-key`,
    body: {
      secret: given.secret,
      ...(given.name === undefined ? {} : { name: given.name }),
    },
  });
}

/** Starts approving the link's provider, and gives the provider's page to send the person to. */
export async function startApproval(token: string): Promise<string> {
  const started = await request<OpenedApproval>({
    method: "POST",
    path: `/v1/connection-links/${encodeSegment(token, "token")}/approval`,
  });
  return started.url;
}

/** Hands on what the provider sent the person back with, and gives how the approval ended. */
export function finishApproval(
  answer: ApprovalAnswer,
): Promise<ConnectionApproval> {
  return request<ConnectionApproval>({
    method: "POST",
    path: "/v1/connection-approvals",
    body: answer,
  });
}

/** Saves or updates a team-owned OAuth app credential for a provider (manager only). */
export async function setTeamOAuthApp(
  teamId: string,
  app: string,
  payload: { client_id: string; client_secret: string },
): Promise<TeamOAuthApp> {
  assertLength(payload.client_id, 1, 256, "client_id");
  assertLength(payload.client_secret, 1, 8192, "client_secret");
  return request<TeamOAuthApp>({
    method: "PUT",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/oauth-apps/${encodeSegment(app, "app")}`,
    body: payload,
  });
}

/** Removes a team-owned OAuth app credential (manager only). */
export async function deleteTeamOAuthApp(
  teamId: string,
  app: string,
): Promise<void> {
  return requestDone({
    method: "DELETE",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/oauth-apps/${encodeSegment(app, "app")}`,
  });
}
