import type {
  CapabilityDetail,
  CapabilityList,
  CapabilitySummary,
  OperationDetail,
  ProviderDetail,
  ProviderList,
  ProviderOperation,
  TeamProvider,
} from "@duang-ai/api/management";
import { encodeSegment, request } from "../lib/http";

export type Source = TeamProvider;
export type SourceDetail = ProviderDetail;
export type SourceOperation = ProviderOperation;

export type {
  CapabilityDetail,
  CapabilitySummary,
  OperationDetail,
  ProviderDetail,
  ProviderOperation,
  TeamProvider,
};

/** Per-team dynamic status of a provider, merged with the global static catalog on the client. */
export type SourceStatus = {
  name: string;
} & Partial<TeamProvider>;

/** The providers the team can call, each with what it takes to use. */
export async function listSources(
  teamId: string,
): Promise<readonly TeamProvider[]> {
  const listed = await request<ProviderList>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/providers`,
  });
  return listed.providers;
}

/** Only the team's dynamic provider statuses, without the full static catalog. */
export async function listSourceStatuses(
  teamId: string,
): Promise<readonly SourceStatus[]> {
  const listed = await request<{ statuses: readonly SourceStatus[] }>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/providers/status`,
  });
  return listed.statuses;
}

/** One provider, with every operation it has. */
export async function getSource(
  teamId: string,
  provider: string,
): Promise<ProviderDetail> {
  return request<ProviderDetail>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/providers/${encodeSegment(provider, "name")}`,
  });
}

/** One operation of a provider, with what it takes and gives: `provider/name`, by its name within the provider. */
export async function getOperation(
  teamId: string,
  id: string,
): Promise<OperationDetail> {
  const [provider = "", ...rest] = id.split("/");
  return request<OperationDetail>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/providers/${encodeSegment(provider, "name")}/operations/${encodeSegment(rest.join("/"), "operation")}`,
  });
}

/** What the team's agents can ask for without choosing a source, and which sources serve each. */
export async function listCapabilities(
  teamId: string,
): Promise<readonly CapabilitySummary[]> {
  const listed = await request<CapabilityList>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/capabilities`,
  });
  return listed.capabilities;
}

/** One capability, by its name, with what it takes and gives. */
export async function getCapability(
  teamId: string,
  name: string,
): Promise<CapabilityDetail> {
  return request<CapabilityDetail>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/capabilities/${encodeSegment(name, "capability")}`,
  });
}
