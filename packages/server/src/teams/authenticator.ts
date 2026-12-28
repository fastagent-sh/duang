import type { KeyPrincipal, SignedInUser } from "./principal";

/**
 * Turns what a caller presented into who they are. It is given values, not a request: reading a
 * cookie or an `Authorization` header is the job of whoever received the request.
 */
export interface Authenticator {
  /** Undefined when the session is unknown, expired or revoked. */
  session(cookie: string): Promise<SignedInUser | undefined>;
  /** Undefined when the key is unknown, revoked or not a team key. */
  teamKey(key: string): Promise<KeyPrincipal | undefined>;
  /**
   * An agent that presents what it holds as a bearer token: a team key, or the access token an MCP
   * client was given. Undefined when it is neither, or no longer in force.
   */
  agent(token: string): Promise<KeyPrincipal | undefined>;
}
