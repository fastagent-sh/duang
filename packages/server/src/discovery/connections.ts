import type { ConnectionSet } from "../connections/connection";
import { selectConnection } from "../connections/selection";

/** Whether a call can use a connection now. A connection that was deleted is not shown at all. */
export type ConnectionState = "active" | "needs_authorization";

/** A connection of the team to a provider, as an agent chooses among them. */
export interface TeamConnection {
  /** What a call's `connection` names. */
  readonly id: string;
  readonly provider: string;
  readonly name: string;
  readonly state: ConnectionState;
  readonly isDefault: boolean;
}

/**
 * The connection a call that names none would use, if the team has one. An operation that works
 * with no credential needs none (`not_needed`), but a connection the team has is still the one
 * used, and one that cannot be used is not passed over.
 */
export type DefaultConnection =
  | { readonly state: "none" }
  | { readonly state: "not_needed" }
  | { readonly state: "multiple" }
  | {
      readonly state: ConnectionState;
      readonly id: string;
      readonly name: string;
    };

function stateOf(
  set: ConnectionSet,
  connectionId: string,
  now: number,
): ConnectionState | undefined {
  const selected = selectConnection(set, {
    teamId: set.teamId,
    provider: set.provider,
    connectionId,
    now,
  });
  if (selected.kind === "selected") return "active";
  // A connection that was deleted is refused when it is named, so it is neither.
  if (selected.kind === "needs_user_action") return "needs_authorization";
  return undefined;
}

/** The team's connections to one provider, oldest first. */
export function teamConnections(
  set: ConnectionSet | undefined,
  now: number,
): TeamConnection[] {
  if (set === undefined) return [];
  return [...set.entries]
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    .flatMap((connection) => {
      const state = stateOf(set, connection.id, now);
      return state === undefined
        ? []
        : [
            {
              id: connection.id,
              provider: set.provider,
              name: connection.name,
              state,
              isDefault: set.defaultId === connection.id,
            },
          ];
    });
}

export function defaultConnection(
  set: ConnectionSet | undefined,
  now: number,
  /** The operation works with no credential. */
  anonymous = false,
): DefaultConnection {
  const listed = teamConnections(set, now);
  const explicitDefault = listed.find((one) => one.isDefault);
  if (explicitDefault !== undefined) {
    return {
      state: explicitDefault.state,
      id: explicitDefault.id,
      name: explicitDefault.name,
    };
  }
  if (set?.defaultId === undefined) {
    if (listed.length === 1) {
      const only = listed[0] as TeamConnection;
      return { state: only.state, id: only.id, name: only.name };
    }
    if (listed.length > 1) return { state: "multiple" };
  }
  return { state: anonymous ? "not_needed" : "none" };
}
