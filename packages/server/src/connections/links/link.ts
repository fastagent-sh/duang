import { newConnectionId, newTypeId } from "@duang-ai/engine/ids";
import type { Redacted } from "effect";
import { type Actor, actorRef, type MemberActor } from "../../lib/actor";
import type {
  ConnectableProvider,
  ConnectableProviders,
} from "../../providers/directory";
import { ConnectionError } from "../error";
import { checkedConnectionName } from "../name";
import type { ConnectionStore } from "../store";
import { ConnectionConflict } from "../store";
import { newToken } from "./token";

/** What a link says its call asked for is cut to this, however long an address is. */
const WANTED_MAX = 200;

/** Long enough to be of use, short enough that a person who walked away finds it dead. */
export const CONNECTION_LINK_TTL_MS = 10 * 60 * 1000;

/**
 * The way a team member adds a connection: a one-time address that names the team and the
 * provider. It is not a credential. Whoever follows it still has to be signed in as a member of
 * that team, and it holds nothing a call could use.
 */
export interface ConnectionLink {
  readonly id: string;
  readonly token: string;
  readonly teamId: string;
  readonly provider: string;
  readonly createdBy: string;
  readonly createdAt: number;
  readonly expiresAt: number;
  /**
   * The connection this link re-authorizes, when its secret stopped working. Absent when the link
   * adds a new connection. A team has at most one pending link for each of the two.
   */
  readonly repairs?: string;
  /**
   * What the call that sent a person here asked for: a capability, or a method and an address
   * without its query. The latest call to ask for the same link, since the link is shared. Absent
   * when a member opened the link.
   */
  readonly wanted?: string;
  /** Set when the link was used, with the connection it made. */
  readonly closed?: { readonly at: number; readonly connectionId: string };
}

export interface ConnectionLinkStore {
  /**
   * The team's pending link for this provider, or a new one made from `candidate`. Two callers at
   * once get the same link. `reused` says which happened.
   */
  open(candidate: ConnectionLink): Promise<{
    readonly link: ConnectionLink;
    readonly reused: boolean;
  }>;
  find(token: string): Promise<ConnectionLink | undefined>;
  /**
   * Marks the link used by the connection that is about to exist, only if it is still pending and
   * was unexpired at `aliveAt` (by default `at`). False means somebody else used it first, or it
   * ran out. An approval gives the time it set out, so that the minutes a member spends at the
   * provider do not count against the link.
   */
  claim(
    link: ConnectionLink,
    connectionId: string,
    at: number,
    aliveAt?: number,
  ): Promise<boolean>;
}

/** The part of the credential service that takes in a secret. */
export interface SecretIntake {
  store(given: {
    readonly teamId: string;
    readonly provider: string;
    readonly secret: Redacted.Redacted<Readonly<Record<string, string>>>;
  }): Promise<
    | { readonly kind: "stored"; readonly secretRef: string }
    | { readonly kind: "unknown_provider" }
    | { readonly kind: "no_credentials" }
    | { readonly kind: "invalid_secret"; readonly problem: string }
  >;
  remove(teamId: string, secretRef: string): Promise<void>;
  getTeamOAuthApp?(
    teamId: string,
    app: string,
  ): Promise<
    | { readonly configured: true; readonly clientId: string }
    | { readonly configured: false }
  >;
}

export interface ConnectionLinkServices {
  readonly links: ConnectionLinkStore;
  readonly connections: ConnectionStore;
  readonly credentials: SecretIntake;
  readonly providers: ConnectableProviders;
  readonly now?: () => number;
}

export interface ConnectionLinkView {
  readonly link: ConnectionLink;
  readonly provider: ConnectableProvider;
}

/** What a member can do with connection links. */
export interface ConnectionLinks {
  /**
   * A pending link for the provider, reused when the team already has one. With `repairs`, a link
   * that replaces the secret of that connection instead of adding another.
   */
  open(
    provider: string,
    repairs?: string,
  ): Promise<ConnectionLinkView & { readonly reused: boolean }>;
  /** What the page shows. A link of another team is `not_found`; a used or expired one is `gone`. */
  describe(token: string): Promise<ConnectionLinkView>;
  /** Stores the pasted secret and makes the team's connection from it. */
  complete(
    token: string,
    given: {
      readonly secret: Redacted.Redacted<Readonly<Record<string, string>>>;
      readonly name?: unknown;
    },
  ): Promise<{ readonly connectionId: string; readonly provider: string }>;
}

// Two members connecting the same provider at once is the only way to meet a conflict, and a
// reload settles it.
const ATTEMPTS = 3;

async function providerFor(
  services: ConnectionLinkServices,
  teamId: string,
  name: string,
): Promise<ConnectableProvider> {
  const found = await services.providers.find(teamId, name);
  if (found === undefined)
    throw new ConnectionError({ code: "unknown_provider" });
  return found;
}

/**
 * A pending link for the provider, reused when the team already has one. A team key may open one
 * too, so that a call can send a member to connect the account it needs; only a member follows it.
 */
export async function openConnectionLink(
  services: ConnectionLinkServices,
  actor: Actor,
  name: string,
  repairs?: string,
  wanted?: string,
): Promise<ConnectionLinkView & { readonly reused: boolean }> {
  const now = services.now ?? Date.now;
  const info = await providerFor(services, actor.teamId, name);
  if (repairs !== undefined) {
    // A repair names a connection of this team and provider that can still be repaired.
    const current = await services.connections.load(actor.teamId, info.name);
    const target = current.entries.find((entry) => entry.id === repairs);
    if (target === undefined || target.state.kind === "deleted")
      throw new ConnectionError({ code: "not_found" });
  }
  const at = now();
  const { link, reused } = await services.links.open({
    id: newTypeId("cl", at),
    token: newToken(),
    teamId: actor.teamId,
    provider: info.name,
    createdBy: actorRef(actor),
    createdAt: at,
    expiresAt: at + CONNECTION_LINK_TTL_MS,
    ...(repairs === undefined ? {} : { repairs }),
    ...(wanted === undefined ? {} : { wanted: wanted.slice(0, WANTED_MAX) }),
  });
  return { link, provider: info, reused };
}

export function connectionLinks(
  services: ConnectionLinkServices,
  member: MemberActor,
): ConnectionLinks {
  const now = services.now ?? Date.now;
  const provider = (name: string) => providerFor(services, member.teamId, name);

  async function pending(token: string): Promise<ConnectionLink> {
    const link = await services.links.find(token);
    // Someone else's link is the same as none.
    if (link === undefined || link.teamId !== member.teamId)
      throw new ConnectionError({ code: "not_found" });
    if (link.closed !== undefined || link.expiresAt <= now())
      throw new ConnectionError({ code: "gone" });
    return link;
  }

  return {
    open: (name, repairs) =>
      openConnectionLink(services, member, name, repairs),

    async describe(token) {
      const link = await pending(token);
      return { link, provider: await provider(link.provider) };
    },

    async complete(token, given) {
      const link = await pending(token);
      const info = await provider(link.provider);
      const name =
        given.name === undefined
          ? info.name
          : checkedConnectionName(given.name);
      // Stored before the link is claimed: a mistake in what was pasted costs the person nothing,
      // and the same link takes the corrected secret.
      const stored = await services.credentials.store({
        teamId: member.teamId,
        provider: link.provider,
        secret: given.secret,
      });
      if (stored.kind !== "stored") {
        if (stored.kind === "invalid_secret")
          throw new ConnectionError({ code: "invalid_secret" });
        throw new ConnectionError({ code: "unknown_provider" });
      }
      const connectionId = link.repairs ?? newConnectionId(now());
      let replaced: string | undefined;
      try {
        // Claimed before the connection changes, so a link makes at most one change.
        if (!(await services.links.claim(link, connectionId, now())))
          throw new ConnectionError({ code: "gone" });
        if (link.repairs === undefined)
          await addConnection(services.connections, member, {
            id: connectionId,
            provider: link.provider,
            name,
            secretRef: stored.secretRef,
            at: now,
          });
        else
          replaced = await reauthorize(services.connections, member, {
            id: connectionId,
            provider: link.provider,
            secretRef: stored.secretRef,
            at: now,
          });
      } catch (error) {
        // Nothing refers to the secret, and nothing will: it must not be left behind.
        await services.credentials.remove(member.teamId, stored.secretRef);
        throw error;
      }
      // The secret that stopped working is no longer named by anything.
      if (replaced !== undefined)
        await services.credentials.remove(member.teamId, replaced);
      return { connectionId, provider: link.provider };
    },
  };
}

/** Replaces the secret of a connection and makes it usable again; returns the secret it replaced. */
async function reauthorize(
  store: ConnectionStore,
  member: MemberActor,
  given: { id: string; provider: string; secretRef: string; at: () => number },
): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const current = await store.load(member.teamId, given.provider);
    const entry = current.entries.find(
      (candidate) => candidate.id === given.id,
    );
    if (entry === undefined || entry.state.kind === "deleted")
      throw new ConnectionError({ code: "gone" });
    const change = current.authorize(
      member,
      given.id,
      {
        ...entry.authorization,
        secretRef: given.secretRef,
      },
      given.at(),
    );
    try {
      await store.save(change);
      return entry.authorization.secretRef;
    } catch (error) {
      if (error instanceof ConnectionConflict && attempt < ATTEMPTS) continue;
      throw error;
    }
  }
}

async function addConnection(
  store: ConnectionStore,
  member: MemberActor,
  given: {
    id: string;
    provider: string;
    name: string;
    secretRef: string;
    at: () => number;
  },
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const current = await store.load(member.teamId, given.provider);
    const change = current.add(
      member,
      {
        id: given.id,
        name: given.name,
        authorization: { kind: "api_key", secretRef: given.secretRef },
      },
      given.at(),
    );
    try {
      await store.save(change);
      return;
    } catch (error) {
      if (error instanceof ConnectionConflict && attempt < ATTEMPTS) continue;
      throw error;
    }
  }
}
