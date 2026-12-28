/** A team's data key as stored: sealed by one of the deployment's keys, never in the clear. */
export interface StoredDataKey {
  /** Which of the deployment's keys sealed it, so that keys can be replaced. */
  readonly keyId: string;
  readonly wrapped: Uint8Array<ArrayBuffer>;
}

export interface StoredSecret {
  readonly ref: string;
  readonly teamId: string;
  readonly provider: string;
  /** What the provider's definition said about where this secret goes, when it was sealed. */
  readonly scope: string;
  readonly iv: Uint8Array<ArrayBuffer>;
  readonly ciphertext: Uint8Array<ArrayBuffer>;
  /**
   * When the access token sealed in an OAuth secret stops working, when the server said. Not
   * sealed: changing it can only make a refresh come early or late.
   */
  readonly accessExpiresAt?: number;
}

/** A team-owned OAuth app credential (client_id in clear, client_secret sealed under the team's data key). */
export interface StoredTeamOAuthApp {
  readonly teamId: string;
  readonly app: string;
  readonly clientId: string;
  readonly iv: Uint8Array<ArrayBuffer>;
  readonly ciphertext: Uint8Array<ArrayBuffer>;
}

/** Holds only ciphertext. Whoever can read it still cannot open a secret without the wrapping key. */
export interface SecretStore {
  dataKey(teamId: string): Promise<StoredDataKey | undefined>;
  /** Keeps the first key written for a team and returns whichever is stored. */
  putDataKey(teamId: string, key: StoredDataKey): Promise<StoredDataKey>;
  put(secret: StoredSecret): Promise<void>;
  /** Only a secret of this team: another team's reference is the same as none. */
  get(teamId: string, ref: string): Promise<StoredSecret | undefined>;
  delete(teamId: string, ref: string): Promise<void>;
  /**
   * Runs `work` with the secret held against anyone else renewing it, so that two requests that
   * find a token run out refresh it once: an authorization server may end a refresh token the
   * first time it is used, and treat a second use as theft. `write` replaces the sealed value
   * and the expiry while the secret is held.
   */
  renew<T>(
    teamId: string,
    ref: string,
    work: (
      held: StoredSecret | undefined,
      write: (
        next: Pick<StoredSecret, "iv" | "ciphertext" | "accessExpiresAt">,
      ) => Promise<void>,
    ) => Promise<T>,
  ): Promise<T>;
  getOAuthApp(
    teamId: string,
    app: string,
  ): Promise<StoredTeamOAuthApp | undefined>;
  putOAuthApp(app: StoredTeamOAuthApp): Promise<void>;
  deleteOAuthApp(teamId: string, app: string): Promise<void>;
}

/**
 * The key that seals data keys. It lives outside the database, so a copy of the database is not
 * enough to read a credential. A KMS or a local key are two ways to be one.
 */
export interface KeyWrapper {
  /** `context` is authenticated with the data and must be given again to unwrap it. */
  wrap(
    key: Uint8Array<ArrayBuffer>,
    context: Uint8Array<ArrayBuffer>,
  ): Promise<StoredDataKey>;
  unwrap(
    keyId: string,
    wrapped: Uint8Array<ArrayBuffer>,
    context: Uint8Array<ArrayBuffer>,
  ): Promise<Uint8Array<ArrayBuffer>>;
}
