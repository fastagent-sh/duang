import type {
  AuthorizationFailure,
  Connection,
  ConnectionSet,
} from "./connection";

export interface ConnectionSelection {
  readonly teamId: string;
  readonly provider: string;
  readonly connectionId?: string;
  readonly requiredScopes?: readonly string[];
  readonly now: number;
}

export type SelectedConnection =
  | { readonly kind: "selected"; readonly connection: Connection }
  /** Only this outcome allows the caller to consider anonymous access or cloud credentials. */
  | { readonly kind: "none" }
  | { readonly kind: "invalid_input"; readonly field: "account" }
  | {
      readonly kind: "ambiguous";
      readonly provider: string;
      readonly accounts: readonly string[];
    }
  | {
      readonly kind: "needs_user_action";
      readonly reason: AuthorizationFailure | "expired" | "deleted";
      readonly userAction: {
        readonly kind: "connect_account";
        readonly provider: string;
        /** Absent when no existing connection can be repaired, so a new one must be added. */
        readonly connection?: string;
      };
    };

export function selectConnection(
  connections: ConnectionSet,
  request: ConnectionSelection,
): SelectedConnection {
  if (!Number.isSafeInteger(request.now) || request.now < 0) {
    throw new Error("Invalid selection timestamp");
  }
  if (
    connections.teamId !== request.teamId ||
    connections.provider !== request.provider
  ) {
    return { kind: "invalid_input", field: "account" };
  }
  let connection: Connection | undefined;
  const explicitId = request.connectionId;
  const id = explicitId ?? connections.defaultId;
  if (id !== undefined) {
    connection = connections.entries.find((entry) => entry.id === id);
    if (connection === undefined)
      return { kind: "invalid_input", field: "account" };
    if (connection.state.kind === "deleted") {
      // A deleted connection cannot be repaired. Naming one that does not exist any more is
      // a caller error; a deleted default asks for a new connection and never picks another.
      if (explicitId !== undefined)
        return { kind: "invalid_input", field: "account" };
      return {
        kind: "needs_user_action",
        reason: "deleted",
        userAction: { kind: "connect_account", provider: connection.provider },
      };
    }
  } else {
    const live = connections.entries.filter(
      (entry) => entry.state.kind !== "deleted",
    );
    if (live.length === 0) return { kind: "none" };
    if (live.length > 1) {
      return {
        kind: "ambiguous",
        provider: connections.provider,
        accounts: live.map((entry) => entry.id),
      };
    }
    connection = live[0] as Connection;
  }
  if (connection.state.kind === "needs_authorization") {
    return needsAuthorization(connection, connection.state.reason);
  }
  const authorization = connection.authorization;
  if (
    authorization.expiresAt !== undefined &&
    authorization.expiresAt <= request.now
  ) {
    return needsAuthorization(connection, "expired");
  }
  if (
    authorization.kind === "oauth" &&
    request.requiredScopes?.some(
      (scope) => !authorization.scopes.includes(scope),
    )
  ) {
    return needsAuthorization(connection, "missing_scopes");
  }
  return { kind: "selected", connection };
}

function needsAuthorization(
  connection: Connection,
  reason: Exclude<
    Extract<SelectedConnection, { kind: "needs_user_action" }>["reason"],
    "deleted"
  >,
): SelectedConnection {
  return {
    kind: "needs_user_action",
    reason,
    userAction: {
      kind: "connect_account",
      provider: connection.provider,
      connection: connection.id,
    },
  };
}
