import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RequestError } from "../lib/http";
import {
  type CreatedKey,
  createKey,
  listKeys,
  renameKey,
  revokeKey,
  type TeamKey,
} from "./keys-requests";

export type { CreatedKey, TeamKey };

const keysOf = (teamId: string) => ["keys", teamId] as const;

export type KeysProblem = "unreachable" | "failed";

/** The keys of a team. `keys` is `undefined` until they are known or when they could not be. */
export function useKeys(teamId: string): {
  keys: TeamKey[] | undefined;
  problem: KeysProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: keysOf(teamId),
    queryFn: () => listKeys(teamId),
  });
  return {
    keys: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

export type KeyProblem =
  /** The name is not one the server takes. */
  | "name_invalid"
  /** The key is no longer there: someone revoked it. */
  | "gone"
  | KeysProblem;

export function useCreateKey(teamId: string): {
  createKey(name: string, then: (created: CreatedKey) => void): void;
  pending: boolean;
  problem: KeyProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (name: string) => createKey(teamId, name),
    onSuccess: () => client.invalidateQueries({ queryKey: keysOf(teamId) }),
    // The key's secret is in the answer, and is kept nowhere but in what is given to `then`.
    gcTime: 0,
  });
  return {
    createKey: (name, then) =>
      mutation.mutate(name, {
        onSuccess: (created) => {
          then(created);
          mutation.reset();
        },
      }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfKey(mutation.error) : null,
  };
}

export function useRenameKey(teamId: string): {
  renameKey(keyId: string, name: string, then: () => void): void;
  pending: boolean;
  problem: KeyProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (change: { keyId: string; name: string }) =>
      renameKey(teamId, change.keyId, change.name),
    onSettled: () => client.invalidateQueries({ queryKey: keysOf(teamId) }),
  });
  return {
    renameKey: (keyId, name, then) =>
      mutation.mutate({ keyId, name }, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfKey(mutation.error) : null,
  };
}

export function useRevokeKey(teamId: string): {
  revokeKey(keyId: string, then: () => void): void;
  pending: boolean;
  problem: KeyProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (keyId: string) => revokeKey(teamId, keyId),
    onSettled: () => client.invalidateQueries({ queryKey: keysOf(teamId) }),
  });
  return {
    revokeKey: (keyId, then) => mutation.mutate(keyId, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfKey(mutation.error) : null,
  };
}

function problemOf(error: unknown): KeysProblem {
  return error instanceof RequestError && error.failure.kind === "unreachable"
    ? "unreachable"
    : "failed";
}

function problemOfKey(error: unknown): KeyProblem {
  if (error instanceof RequestError && error.failure.kind === "refused") {
    if (error.failure.status === 400) return "name_invalid";
    if (error.failure.status === 404) return "gone";
  }
  return problemOf(error);
}
