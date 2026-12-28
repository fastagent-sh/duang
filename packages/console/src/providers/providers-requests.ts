import type {
  CustomProvider,
  CustomProviderBody,
  OpenApiImport,
  OpenApiImportBody,
  ProviderList,
} from "@duang-ai/api/management";
import { encodeSegment, request, requestDone } from "../lib/http";

export type {
  CustomProvider,
  CustomProviderBody,
  OpenApiImport,
  OpenApiImportBody,
};

export async function listCustomProviders(
  teamId: string,
): Promise<CustomProvider[]> {
  const found = await request<ProviderList>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/providers?custom=true`,
  });
  return found.providers.flatMap((one) =>
    one.registration === undefined
      ? []
      : [{ name: one.name, ...one.registration }],
  );
}

export async function registerCustomProvider(
  teamId: string,
  given: CustomProviderBody,
): Promise<CustomProvider> {
  return request<CustomProvider>({
    method: "POST",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/providers`,
    body: given,
  });
}

export async function removeCustomProvider(
  teamId: string,
  name: string,
): Promise<void> {
  return requestDone({
    method: "DELETE",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/providers/${encodeSegment(name, "name")}`,
  });
}

export async function importOperations(
  teamId: string,
  name: string,
  given: OpenApiImportBody,
): Promise<OpenApiImport> {
  return request<OpenApiImport>({
    method: "PUT",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/providers/${encodeSegment(name, "name")}/operations`,
    body: given,
  });
}

export async function removeOperations(
  teamId: string,
  name: string,
): Promise<void> {
  return requestDone({
    method: "DELETE",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/providers/${encodeSegment(name, "name")}/operations`,
  });
}
