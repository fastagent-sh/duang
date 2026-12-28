import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { RequestError } from "../lib/http";
import { useBusyUntilLeft } from "../shell/use-busy-until-left";
import {
  type ApprovalAnswer,
  type ConnectableProvider,
  type Connection,
  type ConnectionApproval,
  type ConnectionLinkPage,
  completeConnectionLink,
  deleteConnection,
  describeConnectionLink,
  finishApproval,
  listConnectableProviders,
  listConnections,
  makeDefaultConnection,
  openConnectionLink,
  renameConnection,
  setTeamOAuthApp,
  startApproval,
  type TeamOAuthApp,
} from "./connections-requests";

export type {
  ConnectableProvider,
  Connection,
  ConnectionApproval,
  ConnectionLinkPage,
  TeamOAuthApp,
};

const connectionsOf = (teamId: string) => ["connections", teamId] as const;

export type ConnectionsProblem = "unreachable" | "failed";

/** The team's connections. `connections` is `undefined` until they are known or when they could not be. */
export function useConnections(teamId: string): {
  connections: Connection[] | undefined;
  problem: ConnectionsProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: connectionsOf(teamId),
    queryFn: () => listConnections(teamId),
  });
  return {
    connections: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

/** The providers the team can connect an account to. `providers` is `undefined` until they are known or when they could not be. */
export function useConnectableProviders(teamId: string): {
  providers: ConnectableProvider[] | undefined;
  problem: ConnectionsProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: ["connectable-providers", teamId],
    queryFn: () => listConnectableProviders(teamId),
  });
  return {
    providers: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

export type ConnectionProblem =
  /** The name is not one the server takes. */
  | "name_invalid"
  /** The connection is no longer there. */
  | "gone"
  | ConnectionsProblem;

export function useRenameConnection(teamId: string): {
  renameConnection(id: string, name: string, then: () => void): void;
  pending: boolean;
  problem: ConnectionProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (change: { id: string; name: string }) =>
      renameConnection(teamId, change.id, change.name),
    onSettled: () =>
      client.invalidateQueries({ queryKey: connectionsOf(teamId) }),
  });
  return {
    renameConnection: (id, name, then) =>
      mutation.mutate({ id, name }, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfChange(mutation.error) : null,
  };
}

export function useMakeDefaultConnection(teamId: string): {
  makeDefault(id: string): void;
  problem: ConnectionProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (id: string) => makeDefaultConnection(teamId, id),
    onSettled: () =>
      client.invalidateQueries({ queryKey: connectionsOf(teamId) }),
  });
  return {
    makeDefault: (id) => mutation.mutate(id),
    problem: mutation.isError ? problemOfChange(mutation.error) : null,
  };
}

export function useDeleteConnection(teamId: string): {
  deleteConnection(id: string, then: () => void): void;
  pending: boolean;
  problem: ConnectionProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (id: string) => deleteConnection(teamId, id),
    onSettled: () =>
      client.invalidateQueries({ queryKey: connectionsOf(teamId) }),
  });
  return {
    deleteConnection: (id, then) => mutation.mutate(id, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfChange(mutation.error) : null,
  };
}

export type ConnectProblem =
  /** What was pasted, or the name, is not one the server takes. */
  | "not_accepted"
  /** The connection to replace is no longer there. */
  | "gone"
  | ConnectionsProblem;

/**
 * Connects an account to a provider: opens the team's link for it, or for the connection to
 * replace, and follows it with what was pasted. What was pasted is kept nowhere once it is sent.
 */
export function useConnectAccount(teamId: string): {
  connect(
    given: {
      provider: string;
      secret: Record<string, string>;
      name?: string;
      /** The connection whose secret this replaces. */
      repairs?: string;
    },
    then: () => void,
  ): void;
  pending: boolean;
  problem: ConnectProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (given: {
      provider: string;
      secret: Record<string, string>;
      name?: string;
      repairs?: string;
    }) => {
      const token = await openConnectionLink(
        teamId,
        given.provider,
        given.repairs,
      );
      return completeConnectionLink(token, {
        secret: given.secret,
        ...(given.name === undefined ? {} : { name: given.name }),
      });
    },
    onSuccess: () =>
      client.invalidateQueries({ queryKey: connectionsOf(teamId) }),
    gcTime: 0,
  });
  return {
    connect: (given, then) => mutation.mutate(given, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError
      ? problemOfConnect(
          mutation.error,
          mutation.variables?.repairs !== undefined,
        )
      : null,
  };
}

export type LinkProblem =
  /** There is no such link, or it is for a team the person is not in. */
  | "missing"
  /** The link was used or has expired. */
  | "used_up"
  | ConnectionsProblem;

/** What a link is for. `page` is `undefined` until it is known or when it could not be. */
export function useConnectionLink(token: string): {
  page: ConnectionLinkPage | undefined;
  problem: LinkProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: ["connection-link", token],
    queryFn: () => describeConnectionLink(token),
  });
  return {
    page: query.data,
    problem: query.isError ? problemOfLink(query.error) : null,
    retry: () => void query.refetch(),
  };
}

export type CompleteProblem =
  /** What was pasted, or the name, is not one the server takes. */
  "not_accepted" | LinkProblem;

export function useCompleteConnectionLink(token: string): {
  complete(
    given: { secret: Record<string, string>; name?: string },
    then: (connection: Connection) => void,
  ): void;
  pending: boolean;
  problem: CompleteProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (given: { secret: Record<string, string>; name?: string }) =>
      completeConnectionLink(token, given),
    onSuccess: () => client.invalidateQueries({ queryKey: ["connections"] }),
    // What was pasted is the variables of the request, and is kept nowhere once it has been used.
    gcTime: 0,
  });
  return {
    complete: (given, then) => mutation.mutate(given, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfComplete(mutation.error) : null,
  };
}

/**
 * Sets out to approve a provider on its own site: from a link's page, or from the team's
 * connections, which opens a link first. `leave` is given the provider's page.
 */
export function useStartApproval(): {
  start(
    from:
      | { readonly token: string }
      | {
          readonly teamId: string;
          readonly provider: string;
          /** The connection whose approval this replaces. */
          readonly repairs?: string;
        },
    leave: (url: string) => void,
  ): void;
  pending: boolean;
  problem: LinkProblem | null;
} {
  const mutation = useMutation({
    mutationFn: async (
      from:
        | { readonly token: string }
        | { teamId: string; provider: string; repairs?: string },
    ) =>
      startApproval(
        "token" in from
          ? from.token
          : await openConnectionLink(from.teamId, from.provider, from.repairs),
      ),
  });
  const busy = useBusyUntilLeft(mutation);
  return {
    start: (from, leave) => mutation.mutate(from, { onSuccess: leave }),
    pending: busy,
    problem: mutation.isError ? problemOfLink(mutation.error) : null,
  };
}

export type ApprovalProblem =
  /** It was started by someone else, or for a team the person is not in. */
  | "not_theirs"
  /** It was finished already, ran out, or its link was used or ran out. */
  | "used_up"
  | ConnectionsProblem;

/**
 * Hands on, once, what the provider sent the person back with. `outcome` is `undefined` until it
 * is known or when it could not be.
 */
export function useFinishApproval(answer: ApprovalAnswer | undefined): {
  outcome: ConnectionApproval | undefined;
  problem: ApprovalProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: finishApproval,
    onSuccess: () => client.invalidateQueries({ queryKey: ["connections"] }),
  });
  // An approval finishes once, so it is handed on once, however often the page is drawn.
  const handed = useRef(false);
  const { mutate } = mutation;
  useEffect(() => {
    if (answer === undefined || handed.current) return;
    handed.current = true;
    mutate(answer);
  }, [answer, mutate]);
  return {
    outcome: mutation.data,
    problem: mutation.isError ? problemOfApproval(mutation.error) : null,
  };
}

export function useOpenConnectionLink(teamId: string): {
  open(
    given: { readonly provider: string; readonly repairs?: string },
    then: (token: string) => void,
  ): void;
  pending: boolean;
  problem: ConnectionsProblem | null;
} {
  const mutation = useMutation({
    mutationFn: (given: {
      readonly provider: string;
      readonly repairs?: string;
    }) => openConnectionLink(teamId, given.provider, given.repairs),
  });
  return {
    open(given, then) {
      mutation.mutate(given, { onSuccess: then });
    },
    pending: mutation.isPending,
    problem: mutation.isError ? problemOf(mutation.error) : null,
  };
}

export function useSaveTeamOAuthApp(
  teamId: string,
  token: string,
): {
  save(
    app: string,
    payload: { client_id: string; client_secret: string },
    then?: () => void,
  ): void;
  pending: boolean;
  problem: "forbidden" | ConnectionsProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({
      app,
      payload,
    }: {
      app: string;
      payload: { client_id: string; client_secret: string };
    }) => setTeamOAuthApp(teamId, app, payload),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["connection-link", token] }),
  });
  return {
    save(app, payload, then) {
      mutation.mutate(
        { app, payload },
        {
          onSuccess: () => then?.(),
        },
      );
    },
    pending: mutation.isPending,
    problem: mutation.isError
      ? statusOf(mutation.error) === 403
        ? "forbidden"
        : problemOf(mutation.error)
      : null,
  };
}

function problemOfApproval(error: unknown): ApprovalProblem {
  const status = statusOf(error);
  if (status === 404) return "not_theirs";
  if (status === 410) return "used_up";
  return problemOf(error);
}

function problemOf(error: unknown): ConnectionsProblem {
  return error instanceof RequestError && error.failure.kind === "unreachable"
    ? "unreachable"
    : "failed";
}

function statusOf(error: unknown): number | undefined {
  return error instanceof RequestError && error.failure.kind === "refused"
    ? error.failure.status
    : undefined;
}

function problemOfChange(error: unknown): ConnectionProblem {
  const status = statusOf(error);
  if (status === 400) return "name_invalid";
  if (status === 404) return "gone";
  return problemOf(error);
}

function problemOfConnect(error: unknown, repairing: boolean): ConnectProblem {
  const status = statusOf(error);
  if (status === 400) return "not_accepted";
  if (status === 404 && repairing) return "gone";
  return problemOf(error);
}

function problemOfLink(error: unknown): LinkProblem {
  const status = statusOf(error);
  if (status === 404) return "missing";
  if (status === 410) return "used_up";
  return problemOf(error);
}

function problemOfComplete(error: unknown): CompleteProblem {
  return statusOf(error) === 400 ? "not_accepted" : problemOfLink(error);
}
