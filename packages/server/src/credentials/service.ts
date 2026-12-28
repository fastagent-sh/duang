import type { PreparedRequest } from "@duang-ai/engine/request";
import type { Redacted } from "effect";
import type { Secret } from "./inject";
import type { ResponseRefusal, SafeResponse } from "./response";

/** How long a solo/last or native provider request waits for an answer, staying below MCP's 60s client limit. */
export const DEFAULT_TIMEOUT_MS = 45_000;

/**
 * What the rest of the server sees of the credential service. A secret goes in and comes out only
 * as a request already sent: nothing here returns one, so a caller that is compromised can ask
 * for a call but can never read a credential.
 */
export interface CredentialService {
  store(given: {
    readonly teamId: string;
    readonly provider: string;
    readonly secret: Secret;
  }): Promise<StoreResult>;
  send(given: {
    readonly teamId: string;
    readonly secretRef: string;
    readonly request: PreparedRequest;
    readonly timeoutMs?: number;
  }): Promise<SendResult>;
  /**
   * Sends a request with no credential, for an operation (or a provider's own address) whose
   * definition says it needs none. It is the service that checks the definition says so, as it
   * does for where a request may go, because a caller that could ask for any request to go out
   * unauthenticated would be asking for it to go out from duang's address.
   */
  sendAnonymous(given: {
    readonly teamId: string;
    readonly request: PreparedRequest;
    readonly timeoutMs?: number;
  }): Promise<SendResult>;
  /**
   * Sends a request for a team with the deployment's own account at the provider, for an
   * operation the deployment serves that way. The secret comes from the deployment when the
   * request goes out and is put in it here, as a team's own is; nothing returned holds it. Only a
   * catalog operation that is metered is sent so, never a team's own provider or an address no
   * operation declares.
   */
  sendWithDeploymentAccount(given: {
    readonly teamId: string;
    readonly request: PreparedRequest;
    readonly timeoutMs?: number;
  }): Promise<SendResult>;
  /** Idempotent, and a reference that is not the team's is not found, not refused. */
  remove(teamId: string, secretRef: string): Promise<void>;
  /**
   * Where a member is sent to approve an OAuth provider, or undefined when the provider is not one
   * the deployment has an app for.
   */
  authorizationUrl(given: {
    readonly teamId: string;
    readonly provider: string;
    readonly state: string;
    readonly challenge: string;
    readonly redirectUri: string;
  }): Promise<string | undefined>;
  /**
   * Exchanges the code a member's approval returned for tokens, and seals them. What comes back
   * says whose account it is and what was granted, never a token.
   */
  authorize(given: {
    readonly teamId: string;
    readonly provider: string;
    readonly code: string;
    readonly verifier: string;
    readonly redirectUri: string;
  }): Promise<AuthorizeResult>;
  /** Stores or updates a team-owned OAuth app credential (client_secret is envelope-encrypted). */
  setTeamOAuthApp(given: {
    readonly teamId: string;
    readonly app: string;
    readonly clientId: string;
    readonly clientSecret: Redacted.Redacted<string>;
  }): Promise<void>;
  /** Returns non-secret metadata for a team-owned OAuth app; never exposes client_secret. */
  getTeamOAuthApp(
    teamId: string,
    app: string,
  ): Promise<
    | { readonly configured: true; readonly clientId: string }
    | { readonly configured: false }
  >;
  /** Removes a team-owned OAuth app credential (idempotent). */
  deleteTeamOAuthApp(teamId: string, app: string): Promise<void>;
}

export type AuthorizeResult =
  | {
      readonly kind: "stored";
      readonly secretRef: string;
      readonly account: { readonly subject: string; readonly label: string };
      readonly scopes: readonly string[];
      /** When the authorization ends unless it is given again, when that is known. */
      readonly expiresAt?: number;
    }
  /** Not a provider the deployment authorizes with OAuth. */
  | { readonly kind: "unknown_provider" }
  /** The authorization server would not exchange the code. */
  | { readonly kind: "refused" }
  /** The authorization server could not be asked, or did not answer with tokens. */
  | { readonly kind: "unavailable" }
  /** The tokens came, and whose account they are for could not be told. */
  | { readonly kind: "no_account" };

export type StoreResult =
  | { readonly kind: "stored"; readonly secretRef: string }
  | { readonly kind: "unknown_provider" }
  /** The provider takes no credential, so there is nothing to keep. */
  | { readonly kind: "no_credentials" }
  /** `problem` names a field, never a value. */
  | { readonly kind: "invalid_secret"; readonly problem: string };

export type NotSent =
  | "unknown_secret"
  | "unknown_provider"
  | "provider_mismatch"
  /** The provider's addresses or the way its credential is placed are not what they were when the secret was stored. */
  | "definition_changed"
  /** The address is not under one of the provider's hosts, so the credential is not for it. */
  | "out_of_scope"
  | "destination_refused"
  /** An anonymous send for an operation whose definition does not say it works without a credential. */
  | "credential_required"
  /** The deployment has no account of its own at the provider, or does not serve the operation with one. */
  | "not_offered"
  /** The credential does not fit where the provider says it goes, such as a value no header can hold. */
  | "credential_unusable"
  /** The authorization server refused to renew an OAuth secret: only approving again makes it usable. */
  | "authorization_revoked"
  /** An OAuth secret ran out and the authorization server could not be asked for another. */
  | "authorization_unavailable"
  /** No connection to the provider could be made (it refused, or its name did not resolve), so nothing went out. */
  | "unreachable";

export type SendResult =
  | Extract<SafeResponse, { kind: "response" }>
  /** The provider answered and what it said cannot be passed on safely. */
  | { readonly kind: "refused"; readonly reason: ResponseRefusal }
  /** Nothing went out, so the provider cannot have acted. */
  | { readonly kind: "not_sent"; readonly reason: NotSent }
  /** The request went out and no answer came back, so what the provider did is not known. */
  | { readonly kind: "no_answer" };
