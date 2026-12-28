import type { KeyPrincipal } from "../principal";

/**
 * What a member approved an MCP client to do for a team, as a credential: what a client that
 * presents an access token is held to. It is looked up by the token on every request, so that
 * what ends it ends the token with it.
 */
export interface Grants {
  /**
   * Who the token is, when it is one that is still in force: it has not expired or been revoked,
   * it is for the MCP server, its approval stands, and the person who gave it is still in the team
   * it names. Undefined otherwise, whatever the reason.
   */
  authenticate(token: string): Promise<KeyPrincipal | undefined>;
}

/** How records name a grant, which no team key's name can be. */
export function grantRef(grantId: string): string {
  return `grant:${grantId}`;
}

/** An MCP client a member approved for a team, as the team sees it. */
export interface TeamGrant {
  readonly id: string;
  readonly client: { readonly id: string; readonly name: string };
  readonly person: { readonly id: string; readonly name: string };
  readonly approvedAt: Date;
}

/** The team's approvals, as one of its members sees them. */
export interface TeamGrants {
  list(): Promise<readonly TeamGrant[]>;
  /**
   * Withdraws an approval, and with it the access given under it and the means to get more: the
   * next request of the client is refused. A member withdraws their own, and an owner anyone's.
   */
  revoke(grantId: string): Promise<void>;
}

export interface TeamGrantsPort {
  list(teamId: string): Promise<readonly TeamGrant[]>;
  /** Whose an approval of the team is, when there is one. */
  ownerOf(teamId: string, grantId: string): Promise<string | undefined>;
  revoke(actorId: string, teamId: string, grantId: string): Promise<void>;
}
