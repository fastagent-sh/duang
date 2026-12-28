import type { MemberActor } from "../lib/actor";

export interface ConnectionAccount {
  readonly subject: string;
  readonly label: string;
  readonly avatar?: string;
}

export type Authorization = {
  readonly secretRef: string;
  /** Authorization expiry, not the expiry of an automatically refreshable access token. */
  readonly expiresAt?: number;
} & (
  | { readonly kind: "api_key"; readonly account?: ConnectionAccount }
  | {
      readonly kind: "oauth";
      readonly account: ConnectionAccount;
      readonly scopes: readonly string[];
    }
);

export type AuthorizationFailure =
  | "credential_refused"
  | "authorization_revoked"
  | "missing_scopes";

export interface Connection {
  readonly id: string;
  readonly teamId: string;
  readonly provider: string;
  readonly name: string;
  readonly authorization: Authorization;
  readonly createdBy: string;
  readonly createdAt: number;
  /** Provider revocation can be repaired; a member's deletion cannot. */
  readonly state:
    | { readonly kind: "active" }
    | {
        readonly kind: "needs_authorization";
        readonly reason: AuthorizationFailure;
      }
    | { readonly kind: "deleted" };
}

export interface ConnectionSnapshot {
  readonly teamId: string;
  readonly provider: string;
  readonly entries: readonly Connection[];
  readonly defaultId: string | undefined;
  /** Incremented by every change; persistence updates only if the stored revision is still the one that was loaded. */
  readonly revision: number;
}

export interface NewConnection {
  readonly id: string;
  readonly name: string;
  readonly authorization: Authorization;
}

export interface ConnectionEvent {
  readonly kind:
    | "added"
    | "renamed"
    | "authorized"
    | "deleted"
    | "default_changed"
    | "authorization_failed";
  readonly teamId: string;
  readonly provider: string;
  readonly connectionId: string;
  readonly actor:
    | { readonly kind: "member"; readonly userId: string }
    | { readonly kind: "provider" };
  readonly at: number;
  readonly defaultId: string | undefined;
  /** The revision this event produced. */
  readonly revision: number;
  readonly reason?: AuthorizationFailure;
}

export interface ConnectionChange {
  readonly set: ConnectionSet;
  /** Persist this with the new snapshot in the same transaction. Contains no authorization material. */
  readonly event: ConnectionEvent;
}

/** One team's connections to one provider, so creation and default selection change atomically. */
export class ConnectionSet {
  readonly #snapshot: ConnectionSnapshot;

  private constructor(snapshot: ConnectionSnapshot) {
    this.#snapshot = snapshot;
  }

  static empty(teamId: string, provider: string): ConnectionSet {
    return ConnectionSet.restore({
      teamId,
      provider,
      entries: [],
      defaultId: undefined,
      revision: 0,
    });
  }

  static restore(snapshot: ConnectionSnapshot): ConnectionSet {
    nonBlank(snapshot.teamId, "teamId");
    nonBlank(snapshot.provider, "provider");
    if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0)
      throw new Error("Invalid revision");
    const ids = new Set<string>();
    const entries = snapshot.entries.map((connection) => {
      if (
        connection.teamId !== snapshot.teamId ||
        connection.provider !== snapshot.provider
      ) {
        throw new Error("Connection does not belong to this team and provider");
      }
      nonBlank(connection.id, "connection id");
      nonBlank(connection.name, "connection name");
      nonBlank(connection.createdBy, "creator");
      timestamp(connection.createdAt);
      if (ids.has(connection.id)) throw new Error("Duplicate connection id");
      ids.add(connection.id);
      const state = copyState(connection.state);
      return Object.freeze({
        id: connection.id,
        teamId: snapshot.teamId,
        provider: snapshot.provider,
        name: connection.name,
        authorization: copyAuthorization(connection.authorization),
        createdBy: connection.createdBy,
        createdAt: connection.createdAt,
        state,
      });
    });
    if (snapshot.defaultId !== undefined && !ids.has(snapshot.defaultId)) {
      throw new Error(
        "Default must reference a connection in this team and provider",
      );
    }
    return new ConnectionSet(
      Object.freeze({
        teamId: snapshot.teamId,
        provider: snapshot.provider,
        entries: Object.freeze(entries),
        defaultId: snapshot.defaultId,
        revision: snapshot.revision,
      }),
    );
  }

  get teamId(): string {
    return this.#snapshot.teamId;
  }
  get provider(): string {
    return this.#snapshot.provider;
  }
  get entries(): readonly Connection[] {
    return this.#snapshot.entries;
  }
  get defaultId(): string | undefined {
    return this.#snapshot.defaultId;
  }
  get revision(): number {
    return this.#snapshot.revision;
  }
  snapshot(): ConnectionSnapshot {
    return this.#snapshot;
  }

  add(member: MemberActor, given: NewConnection, at: number): ConnectionChange {
    this.#member(member, at);
    const connection: Connection = {
      id: given.id,
      teamId: this.teamId,
      provider: this.provider,
      name: given.name,
      authorization: given.authorization,
      createdBy: member.userId,
      createdAt: at,
      state: { kind: "active" },
    };
    // Adding a connection never auto-sets a default: a sole live account is used automatically,
    // while multiple accounts require an explicit account choice or a manually set default.
    // A deleted default tombstone is cleared when a replacement is added.
    const current = this.entries.find((entry) => entry.id === this.defaultId);
    const keepDefault =
      current !== undefined && current.state.kind !== "deleted";
    return this.#change(
      [...this.entries, connection],
      keepDefault ? this.defaultId : undefined,
      "added",
      given.id,
      { kind: "member", userId: member.userId },
      at,
    );
  }

  rename(
    member: MemberActor,
    id: string,
    name: string,
    at: number,
  ): ConnectionChange {
    this.#member(member, at);
    const connection = this.#live(id);
    return this.#replace(
      { ...connection, name },
      "renamed",
      { kind: "member", userId: member.userId },
      at,
    );
  }

  authorize(
    member: MemberActor,
    id: string,
    authorization: Authorization,
    at: number,
  ): ConnectionChange {
    this.#member(member, at);
    const connection = this.#live(id);
    // Receipts name the account that served a call, so a connection must keep its identity;
    // a different account is a different connection.
    if (!sameIdentity(connection.authorization, authorization))
      throw new Error("Authorization must keep the connection's account");
    return this.#replace(
      { ...connection, authorization, state: { kind: "active" } },
      "authorized",
      { kind: "member", userId: member.userId },
      at,
    );
  }

  remove(member: MemberActor, id: string, at: number): ConnectionChange {
    this.#member(member, at);
    const connection = this.#live(id);
    // Keep the default reference and tombstone: deleting an account must not silently choose another.
    return this.#replace(
      { ...connection, state: { kind: "deleted" } },
      "deleted",
      { kind: "member", userId: member.userId },
      at,
    );
  }

  setDefault(member: MemberActor, id: string, at: number): ConnectionChange {
    this.#member(member, at);
    this.#live(id);
    return this.#change(
      this.entries,
      id,
      "default_changed",
      id,
      { kind: "member", userId: member.userId },
      at,
    );
  }

  /** Returns undefined when nothing changes, so there is nothing to persist or audit. */
  invalidate(
    id: string,
    reason: AuthorizationFailure,
    at: number,
  ): ConnectionChange | undefined {
    timestamp(at);
    authorizationFailure(reason);
    const connection = this.#get(id);
    if (
      connection.state.kind === "deleted" ||
      (connection.state.kind === "needs_authorization" &&
        connection.state.reason === reason)
    )
      return undefined;
    return this.#replace(
      { ...connection, state: { kind: "needs_authorization", reason } },
      "authorization_failed",
      { kind: "provider" },
      at,
      reason,
    );
  }

  #member(member: MemberActor, at: number): void {
    timestamp(at);
    nonBlank(member.userId, "member");
    if (member.teamId !== this.teamId)
      throw new Error("Member is not in this team");
  }

  #get(id: string): Connection {
    const connection = this.entries.find((entry) => entry.id === id);
    if (connection === undefined)
      throw new Error("Connection is not available");
    return connection;
  }

  #live(id: string): Connection {
    const connection = this.#get(id);
    if (connection.state.kind === "deleted")
      throw new Error("Connection was deleted");
    return connection;
  }

  #replace(
    connection: Connection,
    kind: ConnectionEvent["kind"],
    actor: ConnectionEvent["actor"],
    at: number,
    reason?: AuthorizationFailure,
  ): ConnectionChange {
    return this.#change(
      this.entries.map((entry) =>
        entry.id === connection.id ? connection : entry,
      ),
      this.defaultId,
      kind,
      connection.id,
      actor,
      at,
      reason,
    );
  }

  #change(
    entries: readonly Connection[],
    defaultId: string | undefined,
    kind: ConnectionEvent["kind"],
    connectionId: string,
    actor: ConnectionEvent["actor"],
    at: number,
    reason?: AuthorizationFailure,
  ): ConnectionChange {
    return {
      set: ConnectionSet.restore({
        teamId: this.teamId,
        provider: this.provider,
        entries,
        defaultId,
        revision: this.revision + 1,
      }),
      event: Object.freeze({
        kind,
        teamId: this.teamId,
        provider: this.provider,
        connectionId,
        actor: Object.freeze(actor),
        at,
        defaultId,
        revision: this.revision + 1,
        ...(reason === undefined ? {} : { reason }),
      }),
    };
  }
}

function nonBlank(value: string, field: string): void {
  if (typeof value !== "string" || value.trim() === "")
    throw new Error(`Invalid ${field}`);
}

function timestamp(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error("Invalid timestamp");
}

function copyAccount(account: ConnectionAccount): ConnectionAccount {
  nonBlank(account.subject, "account subject");
  nonBlank(account.label, "account label");
  if (account.avatar !== undefined) nonBlank(account.avatar, "account avatar");
  return Object.freeze({
    subject: account.subject,
    label: account.label,
    ...(account.avatar === undefined ? {} : { avatar: account.avatar }),
  });
}

function copyAuthorization(authorization: Authorization): Authorization {
  nonBlank(authorization.secretRef, "secret reference");
  if (authorization.expiresAt !== undefined) timestamp(authorization.expiresAt);
  const common = {
    secretRef: authorization.secretRef,
    ...(authorization.expiresAt === undefined
      ? {}
      : { expiresAt: authorization.expiresAt }),
  };
  switch (authorization.kind) {
    case "api_key":
      return Object.freeze({
        kind: "api_key",
        ...common,
        ...(authorization.account === undefined
          ? {}
          : { account: copyAccount(authorization.account) }),
      });
    case "oauth":
      for (const scope of authorization.scopes) nonBlank(scope, "scope");
      return Object.freeze({
        kind: "oauth",
        ...common,
        account: copyAccount(authorization.account),
        scopes: Object.freeze([...authorization.scopes]),
      });
    default:
      throw new Error("Invalid authorization kind");
  }
}

function sameIdentity(current: Authorization, next: Authorization): boolean {
  if (current.kind !== next.kind) return false;
  // An API key stored without an account has no identity to preserve.
  return (
    current.account === undefined ||
    current.account.subject === next.account?.subject
  );
}

function authorizationFailure(reason: AuthorizationFailure): void {
  if (
    reason !== "credential_refused" &&
    reason !== "authorization_revoked" &&
    reason !== "missing_scopes"
  ) {
    throw new Error("Invalid authorization failure");
  }
}

function copyState(state: Connection["state"]): Connection["state"] {
  switch (state.kind) {
    case "active":
      return Object.freeze({ kind: "active" });
    case "deleted":
      return Object.freeze({ kind: "deleted" });
    case "needs_authorization":
      authorizationFailure(state.reason);
      return Object.freeze({
        kind: "needs_authorization",
        reason: state.reason,
      });
    default:
      throw new Error("Invalid connection state");
  }
}
