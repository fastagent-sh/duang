import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RequestError } from "../lib/http";
import {
  type CustomProvider,
  type CustomProviderBody,
  importOperations,
  listCustomProviders,
  type OpenApiImport,
  type OpenApiImportBody,
  registerCustomProvider,
  removeCustomProvider,
  removeOperations,
} from "./providers-requests";

export type { CustomProvider, CustomProviderBody, OpenApiImport };

const providersOf = (teamId: string) => ["custom-providers", teamId] as const;
const teamProvidersOf = (teamId: string) =>
  ["connections", teamId, "providers"] as const;
// A team's own providers are among those it can connect to, so that list changes with this one.
const connectableOf = (teamId: string) =>
  ["connectable-providers", teamId] as const;

export type ProvidersProblem = "unreachable" | "failed";

/** The team's own providers. `providers` is `undefined` until they are known or when they could not be. */
export function useCustomProviders(teamId: string): {
  providers: CustomProvider[] | undefined;
  problem: ProvidersProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: providersOf(teamId),
    queryFn: () => listCustomProviders(teamId),
  });
  return {
    providers: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

export type RegisterProblem =
  /** The name is not one a provider can have. */
  | "name_invalid"
  /** The address may not be used. */
  | "address_refused"
  /** What was given does not make a provider, and the server did not say which part. */
  | "not_a_provider"
  | "name_taken"
  | "address_taken"
  /** Nothing answered at the address. */
  | "address_silent"
  | ProvidersProblem;

export function useRegisterProvider(teamId: string): {
  register(
    given: CustomProviderBody,
    then: (provider: CustomProvider) => void,
  ): void;
  pending: boolean;
  problem: RegisterProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (given: CustomProviderBody) =>
      registerCustomProvider(teamId, given),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: providersOf(teamId) }),
        client.invalidateQueries({ queryKey: teamProvidersOf(teamId) }),
        client.invalidateQueries({ queryKey: connectableOf(teamId) }),
      ]);
    },
  });
  return {
    register: (given, then) => mutation.mutate(given, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfRegister(mutation.error) : null,
  };
}

export type RemoveProblem =
  /** The team still has a connection to it. */
  | "in_use"
  /** It is no longer there. */
  | "gone"
  | ProvidersProblem;

export function useRemoveProvider(teamId: string): {
  remove(name: string, then: () => void): void;
  pending: boolean;
  problem: RemoveProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (name: string) => removeCustomProvider(teamId, name),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: providersOf(teamId) }),
        client.invalidateQueries({ queryKey: teamProvidersOf(teamId) }),
        client.invalidateQueries({ queryKey: connectableOf(teamId) }),
      ]);
    },
  });
  return {
    remove: (name, then) => mutation.mutate(name, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfRemove(mutation.error) : null,
  };
}

export type ImportProblem =
  /** The document cannot be imported; `detail` says why, in the server's words about it. */
  | { readonly kind: "not_importable"; readonly detail: string | undefined }
  | { readonly kind: "too_large" }
  /** The provider is no longer there. */
  | { readonly kind: "gone" }
  | { readonly kind: ProvidersProblem };

/** Gives a provider the operations of an OpenAPI document, in place of those it had. */
export function useImportOperations(
  teamId: string,
  name: string,
): {
  importDocument(
    given: OpenApiImportBody,
    then: (imported: OpenApiImport) => void,
  ): void;
  pending: boolean;
  problem: ImportProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (given: OpenApiImportBody) =>
      importOperations(teamId, name, given),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: providersOf(teamId) }),
        client.invalidateQueries({ queryKey: teamProvidersOf(teamId) }),
      ]);
    },
  });
  return {
    importDocument: (given, then) =>
      mutation.mutate(given, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfImport(mutation.error) : null,
  };
}

/** Takes a provider's operations away, so it is reached with native requests only. */
export function useRemoveOperations(teamId: string): {
  remove(name: string, then: () => void): void;
  pending: boolean;
  problem: RemoveProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (name: string) => removeOperations(teamId, name),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: providersOf(teamId) }),
        client.invalidateQueries({ queryKey: teamProvidersOf(teamId) }),
      ]);
    },
  });
  return {
    remove: (name, then) => mutation.mutate(name, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfRemove(mutation.error) : null,
  };
}

function problemOfImport(error: unknown): ImportProblem {
  const refusal = refusalOf(error);
  if (refusal?.status === 400)
    // Only what is wrong with the document the person chose is said in the server's words.
    return {
      kind: "not_importable",
      detail: refusal.field === "openapi" ? refusal.problem : undefined,
    };
  if (refusal?.status === 413) return { kind: "too_large" };
  if (refusal?.status === 404) return { kind: "gone" };
  return { kind: problemOf(error) };
}

function problemOf(error: unknown): ProvidersProblem {
  return error instanceof RequestError && error.failure.kind === "unreachable"
    ? "unreachable"
    : "failed";
}

function refusalOf(
  error: unknown,
):
  | { status: number; code?: string; field?: string; problem?: string }
  | undefined {
  if (!(error instanceof RequestError) || error.failure.kind !== "refused")
    return undefined;
  return error.failure;
}

function problemOfRegister(error: unknown): RegisterProblem {
  const refusal = refusalOf(error);
  switch (refusal?.code) {
    case "name_taken":
      return "name_taken";
    case "address_taken":
      return "address_taken";
    case "unreachable":
      return "address_silent";
    case "invalid_request":
      return refusal.field === "name"
        ? "name_invalid"
        : refusal.field === "base_url"
          ? "address_refused"
          : "not_a_provider";
  }
  return problemOf(error);
}

function problemOfRemove(error: unknown): RemoveProblem {
  const refusal = refusalOf(error);
  if (refusal?.code === "in_use") return "in_use";
  if (refusal?.status === 404) return "gone";
  return problemOf(error);
}
