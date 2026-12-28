/**
 * An agent holding a team key, or an MCP client that a member approved for the team. The key
 * belongs to the team, not to whoever created it; an approval belongs to the team it was given
 * for, and ends with the member's place in it.
 */
export interface KeyPrincipal {
  readonly kind: "key";
  /** What records name the agent by: a team key's id, or `grant:` and an approval's. */
  readonly keyId: string;
  readonly teamId: string;
}

/** What a signed-in person presented. Only the adapter that checked it reads it, to act as them. */
export interface Session {
  readonly cookie: string;
}

/** A person whose session was checked, and who stays that person for as long as this value lives. */
export interface SignedInUser {
  readonly kind: "user";
  readonly userId: string;
  readonly session: Session;
}
