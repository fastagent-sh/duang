import { newConnectionId, newTypeId } from "@duang-ai/engine/ids";
import type { Redacted } from "effect";
import type { MemberActor } from "../../lib/actor";
import type {
  ConnectableProvider,
  ConnectableProviders,
} from "../../providers/directory";
import type { Authorization, Connection } from "../connection";
import { ConnectionError } from "../error";
import type { ConnectionLink, ConnectionLinkStore } from "../links/link";
import { checkedConnectionName } from "../name";
import { ConnectionConflict, type ConnectionStore } from "../store";

/** As long as a connection link lasts: time to sign in at the provider and approve, and no more. */
export const APPROVAL_TTL_MS = 10 * 60 * 1000;

/**
 * A member sent to a provider to approve it, until the provider sends them back. It is the
 * member's own: nobody else's browser can finish it, and it finishes once.
 */
export interface ConnectionApproval {
  readonly id: string;
  readonly stateHash: string;
  readonly linkId: string;
  readonly teamId: string;
  readonly provider: string;
  readonly userId: string;
  readonly verifier: string;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly usedAt?: number;
}

export interface ConnectionApprovalStore {
  put(approval: ConnectionApproval): Promise<void>;
  /** The approval with this state's hash, with the link it was started from. */
  find(stateHash: string): Promise<
    | {
        readonly approval: ConnectionApproval;
        readonly link: ConnectionLink;
      }
    | undefined
  >;
  /** Marks it finished, only if it was not and has not run out. False means it cannot be finished. */
  use(id: string, at: number): Promise<boolean>;
}

/** The part of the credential service that authorizes with a provider. It never returns a token. */
export interface ApprovalCredentials {
  authorizationUrl(given: {
    readonly teamId: string;
    readonly provider: string;
    readonly state: string;
    readonly challenge: string;
    readonly redirectUri: string;
  }): Promise<string | undefined>;
  authorize(given: {
    readonly teamId: string;
    readonly provider: string;
    readonly code: string;
    readonly verifier: string;
    readonly redirectUri: string;
  }): Promise<
    | {
        readonly kind: "stored";
        readonly secretRef: string;
        readonly account: { readonly subject: string; readonly label: string };
        readonly scopes: readonly string[];
        readonly expiresAt?: number;
      }
    | { readonly kind: "unknown_provider" }
    | { readonly kind: "refused" }
    | { readonly kind: "unavailable" }
    | { readonly kind: "no_account" }
  >;
  remove(teamId: string, secretRef: string): Promise<void>;
  setTeamOAuthApp?(given: {
    readonly teamId: string;
    readonly app: string;
    readonly clientId: string;
    readonly clientSecret: Redacted.Redacted<string>;
  }): Promise<void>;
  getTeamOAuthApp?(
    teamId: string,
    app: string,
  ): Promise<
    | { readonly configured: true; readonly clientId: string }
    | { readonly configured: false }
  >;
  deleteTeamOAuthApp?(teamId: string, app: string): Promise<void>;
}

export interface ConnectionApprovalServices {
  readonly approvals: ConnectionApprovalStore;
  readonly links: ConnectionLinkStore;
  readonly connections: ConnectionStore;
  readonly credentials: ApprovalCredentials;
  readonly providers: ConnectableProviders;
  /** Where the provider sends the member back: the console's page, which hands the answer on. */
  readonly redirectUri: string;
  readonly now?: () => number;
}

/** How an approval ended, when it was the member's to finish. Each but `connected` can be tried again from the link. */
export type ApprovalOutcome =
  | { readonly kind: "connected"; readonly connectionId: string }
  /** The member said no at the provider, or the provider sent them back with an error. */
  | { readonly kind: "denied" }
  /** The provider granted less than the operations need. */
  | { readonly kind: "missing_scopes"; readonly missing: readonly string[] }
  /** The link repairs a connection of another account, which a connection never changes. */
  | {
      readonly kind: "different_account";
      readonly approved: string;
      readonly expected: string;
    }
  /** The provider would not give tokens for the approval, or did not say whose account they are for. */
  | { readonly kind: "failed" };

export interface FinishedApproval {
  readonly outcome: ApprovalOutcome;
  readonly link: ConnectionLink;
  readonly provider: ConnectableProvider;
}

// Two members changing the same provider's connections at once is the only way to meet a
// conflict, and a reload settles it.
const ATTEMPTS = 3;

/** Starts an approval from a link the member may follow, and says where to send them. */
export async function startApproval(
  services: ConnectionApprovalServices,
  member: MemberActor,
  link: ConnectionLink,
): Promise<{ readonly url: string }> {
  const now = (services.now ?? Date.now)();
  if (link.teamId !== member.teamId)
    throw new ConnectionError({ code: "not_found" });
  if (link.closed !== undefined || link.expiresAt <= now)
    throw new ConnectionError({ code: "gone" });
  const provider = await services.providers.find(link.teamId, link.provider);
  if (!provider?.supportsOAuth)
    throw new ConnectionError({ code: "unknown_provider" });
  const state = randomToken(32);
  const verifier = randomToken(32);
  const url = await services.credentials.authorizationUrl({
    teamId: link.teamId,
    provider: link.provider,
    state,
    challenge: await sha256(verifier),
    redirectUri: services.redirectUri,
  });
  if (url === undefined)
    throw new ConnectionError({ code: "unknown_provider" });
  await services.approvals.put({
    id: newTypeId("ca", now),
    stateHash: await sha256(state),
    linkId: link.id,
    teamId: link.teamId,
    provider: link.provider,
    userId: member.userId,
    verifier,
    createdAt: now,
    expiresAt: now + APPROVAL_TTL_MS,
  });
  return { url };
}

/** The approval a state names, for the route to check the member against its team. */
export async function findApproval(
  services: ConnectionApprovalServices,
  state: string,
): Promise<
  | { readonly approval: ConnectionApproval; readonly link: ConnectionLink }
  | undefined
> {
  return services.approvals.find(await sha256(state));
}

/**
 * Finishes the member's approval with what the provider sent back: the code, or the error. A
 * connection is made, or the one the link repairs, or the one of the same account, is given the
 * new authorization.
 */
export async function finishApproval(
  services: ConnectionApprovalServices,
  member: MemberActor,
  found: {
    readonly approval: ConnectionApproval;
    readonly link: ConnectionLink;
  },
  answer: { readonly code: string } | { readonly error: string },
): Promise<FinishedApproval> {
  const now = services.now ?? Date.now;
  const { approval, link } = found;
  // Another member's approval is the same as none: only the browser that started it finishes it.
  if (approval.userId !== member.userId || approval.teamId !== member.teamId)
    throw new ConnectionError({ code: "not_found" });
  if (!(await services.approvals.use(approval.id, now())))
    throw new ConnectionError({ code: "gone" });
  // The link had to be pending when the member set out; the time at the provider does not count
  // against it.
  if (link.closed !== undefined || link.expiresAt <= approval.createdAt)
    throw new ConnectionError({ code: "gone" });
  const provider = await services.providers.find(link.teamId, link.provider);
  if (!provider?.supportsOAuth)
    throw new ConnectionError({ code: "unknown_provider" });
  const finished = (outcome: ApprovalOutcome): FinishedApproval => ({
    outcome,
    link,
    provider,
  });
  if ("error" in answer) return finished({ kind: "denied" });

  const authorized = await services.credentials.authorize({
    teamId: link.teamId,
    provider: link.provider,
    code: answer.code,
    verifier: approval.verifier,
    redirectUri: services.redirectUri,
  });
  if (authorized.kind === "unknown_provider")
    throw new ConnectionError({ code: "unknown_provider" });
  if (authorized.kind !== "stored") return finished({ kind: "failed" });
  const { secretRef, account, scopes } = authorized;
  // Nothing refers to the secret unless a connection is made with it.
  const discard = () => services.credentials.remove(link.teamId, secretRef);

  const missing = provider.requiredScopes.filter(
    (scope) => !scopes.includes(scope),
  );
  if (missing.length > 0) {
    await discard();
    return finished({ kind: "missing_scopes", missing });
  }
  const authorization: Authorization = {
    kind: "oauth",
    secretRef,
    account,
    scopes,
    ...(authorized.expiresAt === undefined
      ? {}
      : { expiresAt: authorized.expiresAt }),
  };

  let replaced: string | undefined;
  let connectionId: string;
  try {
    for (let attempt = 1; ; attempt++) {
      const current = await services.connections.load(
        link.teamId,
        link.provider,
      );
      const live = current.entries.filter(
        (entry) => entry.state.kind !== "deleted",
      );
      let target: Connection | undefined;
      if (link.repairs !== undefined) {
        target = live.find((entry) => entry.id === link.repairs);
        if (target === undefined) throw new ConnectionError({ code: "gone" });
        const expected = target.authorization.account;
        // A connection keeps its account: what calls were served by, and receipts name.
        if (
          target.authorization.kind !== "oauth" ||
          expected?.subject !== account.subject
        ) {
          await discard();
          return finished({
            kind: "different_account",
            approved: account.label,
            expected: expected?.label ?? target.name,
          });
        }
      }
      // The same account approved again is the connection it already is, given new tokens.
      else
        target = live.find(
          (entry) =>
            entry.authorization.kind === "oauth" &&
            entry.authorization.account.subject === account.subject,
        );
      connectionId = target?.id ?? newConnectionId(now());
      // Claimed once, before the connection changes, so a link makes at most one change.
      if (
        attempt === 1 &&
        !(await services.links.claim(
          link,
          connectionId,
          now(),
          approval.createdAt,
        ))
      )
        throw new ConnectionError({ code: "gone" });
      const change =
        target === undefined
          ? current.add(
              member,
              {
                id: connectionId,
                name: nameFor(account.label, provider.name),
                authorization,
              },
              now(),
            )
          : current.authorize(member, target.id, authorization, now());
      try {
        await services.connections.save(change);
        replaced = target?.authorization.secretRef;
        break;
      } catch (error) {
        if (error instanceof ConnectionConflict && attempt < ATTEMPTS) continue;
        throw error;
      }
    }
  } catch (error) {
    await discard();
    throw error;
  }
  // The tokens that were replaced are no longer named by anything.
  if (replaced !== undefined)
    await services.credentials.remove(link.teamId, replaced);
  return finished({ kind: "connected", connectionId });
}

// The account is what tells a team's connections to a provider apart, so it is the name a new one
// starts with; one no name can be made of falls back to the provider's.
function nameFor(label: string, provider: string): string {
  try {
    return checkedConnectionName(label);
  } catch {
    return provider;
  }
}

function randomToken(bytes: number): string {
  const random = new Uint8Array(bytes);
  crypto.getRandomValues(random);
  return base64url(random);
}

/** SHA-256 as base64url: a PKCE S256 challenge (RFC 7636), and how a state is kept. */
async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return base64url(new Uint8Array(digest));
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
