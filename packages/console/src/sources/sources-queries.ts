import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useConsoleOptions } from "../console-options";
import { RequestError } from "../lib/http";
import { joinSources } from "./arrange";
import {
  type CapabilityDetail,
  type CapabilitySummary,
  getCapability,
  getOperation,
  getSource,
  listCapabilities,
  listSourceStatuses,
  listSources,
  type OperationDetail,
  type Source,
  type SourceDetail,
  type SourceOperation,
  type SourceStatus,
} from "./sources-requests";

export type {
  CapabilityDetail,
  CapabilitySummary,
  OperationDetail,
  Source,
  SourceDetail,
  SourceOperation,
};

/**
 * Whether a source can be used follows the team's connections, so what is kept of it is kept
 * under them: whatever makes the connections be read again makes it be read again too.
 */
const sourcesOf = (teamId: string) =>
  ["connections", teamId, "providers"] as const;

export type SourcesProblem = "unreachable" | "failed";
/** A source the team cannot call, besides what a list can fail for. */
export type SourceProblem = "not_found" | SourcesProblem;

/** The team's sources. `sources` is `undefined` until they are known or when they could not be. */
export function useSources(teamId: string): {
  sources: readonly Source[] | undefined;
  problem: SourcesProblem | null;
  retry(): void;
} {
  const { loadProvidersCatalog } = useConsoleOptions();
  const hasCatalogLoader = loadProvidersCatalog !== undefined;

  const catalogQuery = useQuery({
    queryKey: ["providers", "catalog"],
    queryFn: async () => (await loadProvidersCatalog?.()) ?? [],
    enabled: hasCatalogLoader,
    staleTime: Number.POSITIVE_INFINITY,
  });

  const statusQuery = useQuery({
    queryKey: [...sourcesOf(teamId), "status"],
    queryFn: () => listSourceStatuses(teamId),
    enabled: hasCatalogLoader,
  });

  const legacyQuery = useQuery({
    queryKey: sourcesOf(teamId),
    queryFn: () => listSources(teamId),
    enabled: !hasCatalogLoader,
  });

  if (!hasCatalogLoader) {
    return {
      sources: legacyQuery.data,
      problem: legacyQuery.isError ? listProblemOf(legacyQuery.error) : null,
      retry: () => void legacyQuery.refetch(),
    };
  }

  const merged =
    catalogQuery.data !== undefined && statusQuery.data !== undefined
      ? joinSources(catalogQuery.data, statusQuery.data)
      : undefined;

  const error = catalogQuery.error ?? statusQuery.error;
  return {
    sources: merged,
    problem:
      catalogQuery.isError || statusQuery.isError ? listProblemOf(error) : null,
    retry: () => {
      if (catalogQuery.isError) void catalogQuery.refetch();
      if (statusQuery.isError) void statusQuery.refetch();
    },
  };
}

/** One source, by its name, with every operation it has. */
export function useSource(
  teamId: string,
  provider: string,
  options: { enabled?: boolean } = {},
): {
  source: SourceDetail | undefined;
  problem: SourceProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: [...sourcesOf(teamId), provider],
    queryFn: () => getSource(teamId, provider),
    enabled: options.enabled ?? true,
    // A source the team cannot call will not appear by asking again.
    retry: (count, error) => statusOf(error) !== 404 && count < 3,
  });
  return {
    source: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

/** One operation, by `provider/name`: nothing is asked for while there is none to show. */
export function useOperation(
  teamId: string,
  id: string | null,
): {
  operation: OperationDetail | undefined;
  problem: SourceProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: [...sourcesOf(teamId), "operation", id],
    queryFn: () => getOperation(teamId, id ?? ""),
    enabled: id !== null,
    retry: (count, error) => statusOf(error) !== 404 && count < 3,
  });
  return {
    operation: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

/** What the team's agents can ask for. `capabilities` is `undefined` until they are known or when they could not be. */
export function useCapabilities(
  teamId: string,
  options: { enabled?: boolean } = {},
): {
  capabilities: readonly CapabilitySummary[] | undefined;
  problem: SourcesProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: [...sourcesOf(teamId), "capabilities"],
    queryFn: () => listCapabilities(teamId),
    enabled: options.enabled ?? true,
  });
  return {
    capabilities: query.data,
    problem: query.isError ? listProblemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

/** One capability, by its name. */
export function useCapability(
  teamId: string,
  name: string,
  options: { enabled?: boolean } = {},
): {
  capability: CapabilityDetail | undefined;
  problem: SourceProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: [...sourcesOf(teamId), "capability", name],
    queryFn: () => getCapability(teamId, name),
    enabled: options.enabled ?? true,
    retry: (count, error) => statusOf(error) !== 404 && count < 3,
  });
  return {
    capability: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

/** Reads cached source metadata to tell whether a provider is a team-specific custom API. */
export function useIsCustomProvider(
  teamId: string | undefined,
): (provider: string) => boolean {
  const client = useQueryClient();
  return (provider) => {
    if (teamId === undefined) return false;
    const detail = client.getQueryData<SourceDetail>([
      ...sourcesOf(teamId),
      provider,
    ]);
    if (detail !== undefined) return detail.provider.custom;
    const listed = client.getQueryData<readonly Source[]>(sourcesOf(teamId));
    if (listed !== undefined) {
      return listed.find((one) => one.name === provider)?.custom === true;
    }
    const statuses = client.getQueryData<readonly SourceStatus[]>([
      ...sourcesOf(teamId),
      "status",
    ]);
    return statuses?.find((one) => one.name === provider)?.custom === true;
  };
}

function listProblemOf(error: unknown): SourcesProblem {
  return error instanceof RequestError && error.failure.kind === "unreachable"
    ? "unreachable"
    : "failed";
}

function problemOf(error: unknown): SourceProblem {
  return statusOf(error) === 404 ? "not_found" : listProblemOf(error);
}

function statusOf(error: unknown): number | undefined {
  return error instanceof RequestError && error.failure.kind === "refused"
    ? error.failure.status
    : undefined;
}
