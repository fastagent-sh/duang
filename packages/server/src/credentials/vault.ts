import { injectionOf, isAnonymous } from "@duang-ai/engine/credential-need";
import type {
  AuthField,
  Provider,
  ProviderTokenExchange,
} from "@duang-ai/engine/definition";
import { newTypeId } from "@duang-ai/engine/ids";
import { parseAddress } from "@duang-ai/engine/match";
import type { PreparedRequest } from "@duang-ai/engine/request";
import { Redacted } from "effect";
import {
  checkDestination,
  type DestinationPolicy,
} from "../providers/destination";
import type { ProviderDirectory } from "../providers/directory";
import {
  encodeHostLabel,
  inject,
  type PlaintextSecret,
  redactSecret,
  type Secret,
} from "./inject";
import {
  appFor,
  authorizationUrl,
  type OAuthApp,
  type OAuthApps,
  type OAuthSettings,
  type OAuthTransport,
  oauthApp,
  readAccount,
  requestTokens,
} from "./oauth";
import { outbound } from "./outbound";
import { safeResponse } from "./response";
import { scopeOf } from "./scope";
import type { KeyWrapper, SecretStore, StoredSecret } from "./secret-store";
import {
  type CredentialService,
  DEFAULT_TIMEOUT_MS,
  type NotSent,
} from "./service";
import { exchangeToken } from "./token-exchange";

export const SECRET_FIELD_LIMIT = 8 * 1024;
/** How long before an access token runs out it is renewed, so that one sent just in time is not refused on arrival. */
export const RENEW_MARGIN_MS = 60_000;

export interface VaultDependencies {
  readonly store: SecretStore;
  readonly keyWrapper: KeyWrapper;
  readonly providers: ProviderDirectory;
  readonly destinations: DestinationPolicy;
  readonly fetch: (request: Request) => Promise<Response>;
  /** The deployment's OAuth apps, by name. Without one a provider that names it cannot be authorized. */
  readonly oauthApps?: OAuthApps;
  /**
   * The deployment's own secret for a provider, for the operations it serves with its own account.
   * Without it nothing is sent that way.
   */
  readonly deploymentSecret?: (provider: string) => Promise<Secret | undefined>;
  readonly now?: () => number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Envelope encryption: each team has its own data key, wrapped by a key the deployment holds, and
 * each secret is sealed under the data key. What a ciphertext is sealed for (team, reference and
 * provider) is authenticated with it, so a row copied to another team or reference does not open.
 *
 * An OAuth secret is the access token, as `key`, and the refresh token, as `refresh`. Both are
 * only ever here: exchanging a code, renewing a token and reading whose account it is all happen
 * inside, and nothing returned holds either.
 */
export function createVault(
  dependencies: VaultDependencies,
): CredentialService {
  // `fetch` is called as a plain function: a runtime may refuse the global one called as a method.
  const {
    store,
    keyWrapper: keys,
    providers,
    destinations,
    fetch: sendRequest,
  } = dependencies;
  const apps = dependencies.oauthApps ?? {};
  const now = dependencies.now ?? Date.now;
  const transport: OAuthTransport = {
    fetch: (request) => sendRequest(request),
    destinations,
    now,
  };

  async function dataKey(
    teamId: string,
    create: boolean,
  ): Promise<CryptoKey | undefined> {
    const context = dataKeyContext(teamId);
    let stored = await store.dataKey(teamId);
    if (stored === undefined) {
      if (!create) return undefined;
      const fresh = new Uint8Array(32);
      crypto.getRandomValues(fresh);
      // When two requests create the first key together the store keeps one, and both use it.
      stored = await store.putDataKey(teamId, await keys.wrap(fresh, context));
    }
    const raw = await keys.unwrap(stored.keyId, stored.wrapped, context);
    return crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  }

  async function seal(
    key: CryptoKey,
    where: Pick<StoredSecret, "teamId" | "ref" | "provider" | "scope">,
    secret: Secret,
    isOAuth = false,
  ): Promise<Pick<StoredSecret, "iv" | "ciphertext">> {
    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);
    // Stored as a boolean inside the authenticated ciphertext (never exposed in `Secret`) so
    // dual-mode providers (`allowApiKey: true`) can tell OAuth tokens apart from pasted API keys
    // without redacting any marker string from responses.
    const payload = isOAuth
      ? { ...Redacted.value(secret), __duang_oauth: true }
      : Redacted.value(secret);
    const sealed = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: secretContext(
          where.teamId,
          where.ref,
          where.provider,
          where.scope,
        ),
      },
      key,
      encoder.encode(JSON.stringify(payload)),
    );
    return { iv, ciphertext: new Uint8Array(sealed) };
  }

  async function openWithKind(
    key: CryptoKey,
    stored: StoredSecret,
  ): Promise<{ readonly secret: Secret; readonly isOAuth: boolean }> {
    try {
      const opened = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: stored.iv,
          additionalData: secretContext(
            stored.teamId,
            stored.ref,
            stored.provider,
            stored.scope,
          ),
        },
        key,
        stored.ciphertext,
      );
      const parsed = JSON.parse(decoder.decode(opened)) as Record<
        string,
        unknown
      >;
      const isOAuth = parsed.__duang_oauth === true;
      if (isOAuth) {
        const { __duang_oauth: _, ...fields } = parsed;
        return { secret: redactSecret(fields as PlaintextSecret), isOAuth };
      }
      return {
        secret: redactSecret(parsed as PlaintextSecret),
        isOAuth: false,
      };
    } catch {
      // Not a caller's mistake: the stored bytes or the keys are wrong, and nothing should go out.
      throw new Error("A stored secret cannot be opened");
    }
  }

  async function open(key: CryptoKey, stored: StoredSecret): Promise<Secret> {
    return (await openWithKind(key, stored)).secret;
  }

  /**
   * The provider's OAuth settings and OAuth app credentials for `teamId`: prefers a deployment-wide
   * app when present, and falls back to the team's encrypted OAuth app when `clientOwnership === "team"`.
   */
  async function oauthOf(
    teamId: string,
    provider: Provider,
  ): Promise<
    { readonly oauth: OAuthSettings; readonly app: OAuthApp } | undefined
  > {
    const oauth = provider.auth?.oauth;
    if (oauth === undefined) return undefined;
    const deploymentApp = appFor(apps, oauth);
    if (deploymentApp !== undefined) return { oauth, app: deploymentApp };
    if (oauth.clientOwnership !== "team") return undefined;
    const storedApp = await store.getOAuthApp(teamId, oauth.app);
    if (storedApp === undefined) return undefined;
    const key = await dataKey(teamId, false);
    if (key === undefined) throw new Error("A team OAuth app has no data key");
    let clientSecret: string;
    try {
      const opened = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: storedApp.iv,
          additionalData: oauthAppContext(teamId, oauth.app),
        },
        key,
        storedApp.ciphertext,
      );
      clientSecret = decoder.decode(opened);
    } catch {
      throw new Error("A stored team OAuth app cannot be opened");
    }
    return {
      oauth,
      app: oauthApp(storedApp.clientId, clientSecret),
    };
  }

  type Renewal =
    | {
        readonly kind: "renewed";
        readonly stored: StoredSecret;
        readonly secret: Secret;
      }
    | { readonly kind: "not_sent"; readonly reason: NotSent };

  /**
   * A new access token for the secret, unless another request already got one since `seen` was
   * read, in which case that one is used: a refresh token is used once at a time.
   */
  async function renew(
    key: CryptoKey,
    seen: StoredSecret,
    client: { readonly oauth: OAuthSettings; readonly app: OAuthApp },
  ): Promise<Renewal> {
    return store.renew(seen.teamId, seen.ref, async (held, write) => {
      if (held === undefined)
        return { kind: "not_sent", reason: "unknown_secret" };
      const current = await open(key, held);
      if (!sameBytes(held.ciphertext, seen.ciphertext))
        return { kind: "renewed", stored: held, secret: current };
      const refresh = Redacted.value(current).refresh;
      if (refresh === undefined)
        return { kind: "not_sent", reason: "authorization_revoked" };
      const answer = await requestTokens(
        client.oauth,
        client.app,
        { grant_type: "refresh_token", refresh_token: refresh },
        transport,
      );
      if (answer.kind === "refused")
        // Only `invalid_grant` says the grant itself is gone; any other refusal is the
        // deployment's app or the server, which approving again would not mend.
        return {
          kind: "not_sent",
          reason:
            answer.error === "invalid_grant"
              ? "authorization_revoked"
              : "authorization_unavailable",
        };
      if (answer.kind === "unavailable")
        return { kind: "not_sent", reason: "authorization_unavailable" };
      const { tokens } = answer;
      // A server that does not rotate refresh tokens answers without one, and the old one stands.
      const secret: Secret = redactSecret({
        key: tokens.access,
        refresh: tokens.refresh ?? refresh,
      });
      const next = {
        ...(await seal(key, held, secret, true)),
        ...(tokens.accessExpiresAt === undefined
          ? {}
          : { accessExpiresAt: tokens.accessExpiresAt }),
      };
      await write(next);
      const { accessExpiresAt: _, ...rest } = held;
      return { kind: "renewed", stored: { ...rest, ...next }, secret };
    });
  }

  /**
   * Exchanges stored long-lived fields (e.g. appId + appSecret) for a short-lived token under the
   * store's row lock, so concurrent calls reuse the same freshly issued token.
   */
  async function renewExchange(
    key: CryptoKey,
    seen: StoredSecret,
    exchange: ProviderTokenExchange,
  ): Promise<Renewal> {
    return store.renew(seen.teamId, seen.ref, async (held, write) => {
      if (held === undefined)
        return { kind: "not_sent", reason: "unknown_secret" };
      const current = await open(key, held);
      if (!sameBytes(held.ciphertext, seen.ciphertext))
        return { kind: "renewed", stored: held, secret: current };
      const answer = await exchangeToken(exchange, current, transport);
      if (answer.kind === "refused")
        return { kind: "not_sent", reason: "authorization_revoked" };
      if (answer.kind === "unavailable")
        return { kind: "not_sent", reason: "authorization_unavailable" };
      const secret: Secret = redactSecret({
        ...Redacted.value(current),
        [exchange.tokenField]: answer.token,
      });
      const next = {
        ...(await seal(key, held, secret)),
        ...(answer.expiresAt === undefined
          ? {}
          : { accessExpiresAt: answer.expiresAt }),
      };
      await write(next);
      const { accessExpiresAt: _, ...rest } = held;
      return { kind: "renewed", stored: { ...rest, ...next }, secret };
    });
  }

  return {
    async store({ teamId, provider: name, secret }) {
      const resolved = await providers.find(teamId, name);
      if (resolved === undefined) return { kind: "unknown_provider" };
      const { provider } = resolved;
      if (provider.auth === undefined) return { kind: "no_credentials" };
      // A token pasted in for an OAuth-only provider would run out within the hour and could never
      // be renewed, so it is not taken. Dual-mode providers (`tokenExchange` or `oauth.allowApiKey`)
      // accept their long-lived credentials here.
      if (
        provider.auth.oauth !== undefined &&
        provider.auth.tokenExchange === undefined &&
        !provider.auth.oauth.allowApiKey
      )
        return {
          kind: "invalid_secret",
          problem: "This provider is connected by approving it",
        };
      const problem = secretProblem(secret, provider.auth);
      if (problem !== undefined) return { kind: "invalid_secret", problem };
      const key = await dataKey(teamId, true);
      if (key === undefined) throw new Error("A data key was not created");
      const where = {
        teamId,
        ref: newTypeId("sec", now()),
        provider: name,
        scope: await scopeOf(resolved),
      };
      await store.put({ ...where, ...(await seal(key, where, secret)) });
      return { kind: "stored", secretRef: where.ref };
    },

    async send({ teamId, secretRef, request, timeoutMs }) {
      const stored = await store.get(teamId, secretRef);
      if (stored === undefined)
        return { kind: "not_sent", reason: "unknown_secret" };
      // Everything below comes from the provider's definition, never from the caller: a caller
      // that could pick the address or where the credential goes could send it anywhere.
      const resolved = await providers.find(teamId, stored.provider);
      const provider = resolved?.provider;
      if (resolved === undefined || provider?.auth === undefined)
        return { kind: "not_sent", reason: "unknown_provider" };
      // Checked first and on its own, so that a definition that moved is told apart from storage
      // that was tampered with: the scope is also part of what the secret is sealed with.
      if (stored.scope !== (await scopeOf(resolved)))
        return { kind: "not_sent", reason: "definition_changed" };
      if (request.provider !== stored.provider)
        return { kind: "not_sent", reason: "provider_mismatch" };
      if (!within(request.url, provider.hosts))
        return { kind: "not_sent", reason: "out_of_scope" };
      if (checkDestination(request.url, destinations).kind === "refused")
        return { kind: "not_sent", reason: "destination_refused" };
      const key = await dataKey(teamId, false);
      if (key === undefined) throw new Error("A secret has no data key");
      let current = stored;
      const opened = await openWithKind(key, stored);
      let secret = opened.secret;
      const exchange = provider.auth.tokenExchange;
      const usesExchange =
        exchange !== undefined &&
        hasRequiredFields(secret, provider.auth.fields);
      const isOAuthSecret =
        !usesExchange &&
        provider.auth.oauth !== undefined &&
        (!provider.auth.oauth.allowApiKey ||
          opened.isOAuth ||
          current.accessExpiresAt !== undefined ||
          Redacted.value(secret).refresh !== undefined);
      // A secret sealed for an OAuth connection is only sent with the app that can renew it; one
      // whose app is no longer configured cannot be kept working.
      const client = isOAuthSecret
        ? await oauthOf(teamId, provider)
        : undefined;
      if (isOAuthSecret && client === undefined)
        return { kind: "not_sent", reason: "unknown_provider" };
      let renewed = false;
      if (usesExchange) {
        const tokenValue = Redacted.value(secret)[exchange.tokenField];
        const missingToken =
          typeof tokenValue !== "string" || tokenValue === "";
        const expiringSoon =
          current.accessExpiresAt !== undefined &&
          current.accessExpiresAt - RENEW_MARGIN_MS <= now();
        if (missingToken || expiringSoon) {
          const renewal = await renewExchange(key, current, exchange);
          if (renewal.kind === "not_sent") return renewal;
          ({ stored: current, secret } = renewal);
          renewed = true;
        }
      } else if (
        client !== undefined &&
        current.accessExpiresAt !== undefined &&
        current.accessExpiresAt - RENEW_MARGIN_MS <= now()
      ) {
        const renewal = await renew(key, current, client);
        if (renewal.kind === "not_sent") return renewal;
        ({ stored: current, secret } = renewal);
        renewed = true;
      }
      // How the secret goes in is the operation's own where it says, and the provider's otherwise:
      // an operation can be signed where its provider's public ones are not.
      const operation =
        request.operation === undefined
          ? undefined
          : provider.operations.find((one) => one.key === request.operation);
      if (request.operation !== undefined && operation === undefined)
        return { kind: "not_sent", reason: "unknown_provider" };
      const providerInjections =
        isOAuthSecret && provider.auth.oauth?.inject !== undefined
          ? provider.auth.oauth.inject
          : (provider.auth.inject ?? []);
      const injections =
        operation?.auth?.inject !== undefined
          ? operation.auth.inject
          : isOAuthSecret && provider.auth.oauth?.inject !== undefined
            ? provider.auth.oauth.inject
            : injectionOf(provider, operation);
      const attempt = async (
        with_: Secret,
      ): Promise<
        | Response
        | "unusable"
        | "destination_refused"
        | "unreachable"
        | "no_answer"
      > => {
        let prepared: PreparedRequest;
        try {
          prepared = await inject(
            request,
            injections,
            withAppFields(with_),
            now(),
            provider.hosts,
          );
        } catch {
          return "unusable";
        }
        if (checkDestination(prepared.url, destinations).kind === "refused")
          return "destination_refused";
        try {
          return await sendRequest(
            outbound(
              prepared,
              AbortSignal.timeout(timeoutMs ?? DEFAULT_TIMEOUT_MS),
            ),
          );
        } catch (error) {
          return neverLeft(error) ? "unreachable" : "no_answer";
        }
      };
      // The deployment's own fields go into a request with the connection's secret, and are kept
      // out of what is answered with it.
      const withAppFields = (given: Secret): Secret =>
        client === undefined || client.oauth.appFields.length === 0
          ? given
          : redactSecret({
              ...Redacted.value(given),
              ...Object.fromEntries(
                client.oauth.appFields.map((name) => [
                  name,
                  Redacted.value(
                    client.app.fields[name] as Redacted.Redacted<string>,
                  ),
                ]),
              ),
            });
      let response = await attempt(secret);
      // A 401 says the provider did not act, so an access token that stopped working before it
      // said it would (one revoked on its own, a clock that is off) is renewed and the request
      // made once more. A renewed token that is refused as well is the provider's answer to pass
      // on; a renewal that cannot be had says why, so that an authorization server that is down
      // is not taken for a credential that stopped working.
      if (
        response instanceof Response &&
        response.status === 401 &&
        !renewed &&
        (usesExchange || client !== undefined)
      ) {
        const renewal = usesExchange
          ? await renewExchange(key, current, exchange)
          : await renew(key, current, client as NonNullable<typeof client>);
        await response.body?.cancel().catch(() => {});
        if (renewal.kind === "not_sent") return renewal;
        secret = renewal.secret;
        response = await attempt(secret);
      }
      if (response === "unusable")
        return { kind: "not_sent", reason: "credential_unusable" };
      if (response === "destination_refused")
        return { kind: "not_sent", reason: "destination_refused" };
      if (response === "unreachable")
        return { kind: "not_sent", reason: "unreachable" };
      if (response === "no_answer") return { kind: "no_answer" };
      return safeResponse(
        response,
        withAppFields(secret),
        injections,
        providerInjections,
      );
    },

    async sendAnonymous({ teamId, request, timeoutMs }) {
      // Everything below comes from the provider's definition, never from the caller.
      const resolved = await providers.find(teamId, request.provider);
      if (resolved === undefined)
        return { kind: "not_sent", reason: "unknown_provider" };
      const { provider } = resolved;
      const operation =
        request.operation === undefined
          ? undefined
          : provider.operations.find((one) => one.key === request.operation);
      if (request.operation !== undefined && operation === undefined)
        return { kind: "not_sent", reason: "unknown_provider" };
      if (!isAnonymous(provider, operation))
        return { kind: "not_sent", reason: "credential_required" };
      if (!within(request.url, provider.hosts))
        return { kind: "not_sent", reason: "out_of_scope" };
      if (checkDestination(request.url, destinations).kind === "refused")
        return { kind: "not_sent", reason: "destination_refused" };
      let response: Response;
      try {
        response = await sendRequest(
          outbound(
            request,
            AbortSignal.timeout(timeoutMs ?? DEFAULT_TIMEOUT_MS),
          ),
        );
      } catch (error) {
        return neverLeft(error)
          ? { kind: "not_sent", reason: "unreachable" }
          : { kind: "no_answer" };
      }
      // No secret went out, so there is none to keep out of the answer.
      return safeResponse(response, redactSecret({}), []);
    },

    async sendWithDeploymentAccount({ teamId, request, timeoutMs }) {
      // Everything below comes from the provider's definition, never from the caller: only a
      // metered operation of a catalog provider that takes a key is ever sent with the
      // deployment's account.
      const resolved = await providers.find(teamId, request.provider);
      const provider = resolved?.provider;
      const operation =
        request.operation === undefined
          ? undefined
          : provider?.operations.find((one) => one.key === request.operation);
      if (
        resolved?.source !== "catalog" ||
        provider?.auth === undefined ||
        provider.auth.oauth !== undefined ||
        operation?.usage === undefined
      )
        return { kind: "not_sent", reason: "not_offered" };
      if (!within(request.url, provider.hosts))
        return { kind: "not_sent", reason: "out_of_scope" };
      if (checkDestination(request.url, destinations).kind === "refused")
        return { kind: "not_sent", reason: "destination_refused" };
      const secret = await dependencies.deploymentSecret?.(provider.name);
      if (secret === undefined)
        return { kind: "not_sent", reason: "not_offered" };
      const injections = injectionOf(provider, operation);
      let prepared: PreparedRequest;
      try {
        prepared = await inject(
          request,
          injections,
          secret,
          now(),
          provider.hosts,
        );
      } catch {
        return { kind: "not_sent", reason: "credential_unusable" };
      }
      if (checkDestination(prepared.url, destinations).kind === "refused")
        return { kind: "not_sent", reason: "destination_refused" };
      let response: Response;
      try {
        response = await sendRequest(
          outbound(
            prepared,
            AbortSignal.timeout(timeoutMs ?? DEFAULT_TIMEOUT_MS),
          ),
        );
      } catch (error) {
        return neverLeft(error)
          ? { kind: "not_sent", reason: "unreachable" }
          : { kind: "no_answer" };
      }
      return safeResponse(
        response,
        secret,
        injections,
        provider.auth.inject ?? [],
      );
    },

    async remove(teamId, secretRef) {
      await store.delete(teamId, secretRef);
    },

    async authorizationUrl({ teamId, provider: name, ...given }) {
      const resolved = await providers.find(teamId, name);
      const client =
        resolved === undefined
          ? undefined
          : await oauthOf(teamId, resolved.provider);
      return client === undefined
        ? undefined
        : authorizationUrl(client.oauth, client.app, given);
    },

    async authorize({ teamId, provider: name, code, verifier, redirectUri }) {
      const resolved = await providers.find(teamId, name);
      const client =
        resolved === undefined
          ? undefined
          : await oauthOf(teamId, resolved.provider);
      if (resolved === undefined || client === undefined)
        return { kind: "unknown_provider" };
      const answer = await requestTokens(
        client.oauth,
        client.app,
        {
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri,
          ...(client.oauth.pkce ? { code_verifier: verifier } : {}),
        },
        transport,
      );
      if (answer.kind !== "tokens") return { kind: answer.kind };
      const { tokens } = answer;
      const account = await readAccount(client.oauth, tokens, transport);
      if (account === undefined) return { kind: "no_account" };
      const key = await dataKey(teamId, true);
      if (key === undefined) throw new Error("A data key was not created");
      const where = {
        teamId,
        ref: newTypeId("sec", now()),
        provider: name,
        scope: await scopeOf(resolved),
      };
      const secret: Secret = redactSecret({
        key: tokens.access,
        ...(tokens.refresh === undefined ? {} : { refresh: tokens.refresh }),
      });
      await store.put({
        ...where,
        ...(await seal(key, where, secret, true)),
        ...(tokens.accessExpiresAt === undefined
          ? {}
          : { accessExpiresAt: tokens.accessExpiresAt }),
      });
      // Without a refresh token the authorization ends with the access token; with one, when the
      // server says the refresh token does.
      const expiresAt =
        tokens.refresh === undefined
          ? tokens.accessExpiresAt
          : tokens.refreshExpiresAt;
      return {
        kind: "stored",
        secretRef: where.ref,
        account,
        // A server that grants what was asked for may leave the scope out (RFC 6749 5.1).
        scopes: tokens.scopes ?? client.oauth.scopes,
        ...(expiresAt === undefined ? {} : { expiresAt }),
      };
    },

    async setTeamOAuthApp({ teamId, app, clientId, clientSecret }) {
      const key = await dataKey(teamId, true);
      if (key === undefined) throw new Error("A data key was not created");
      const iv = new Uint8Array(12);
      crypto.getRandomValues(iv);
      const sealed = await crypto.subtle.encrypt(
        {
          name: "AES-GCM",
          iv,
          additionalData: oauthAppContext(teamId, app),
        },
        key,
        encoder.encode(Redacted.value(clientSecret)),
      );
      await store.putOAuthApp({
        teamId,
        app,
        clientId,
        iv,
        ciphertext: new Uint8Array(sealed),
      });
    },

    async getTeamOAuthApp(teamId, app) {
      const existing = await store.getOAuthApp(teamId, app);
      return existing === undefined
        ? { configured: false }
        : { configured: true, clientId: existing.clientId };
    },

    async deleteTeamOAuthApp(teamId, app) {
      await store.deleteOAuthApp(teamId, app);
    },
  };
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

function hasRequiredFields(
  secret: Secret,
  fields: readonly AuthField[],
): boolean {
  const plaintext = Redacted.value(secret);
  return fields.every((field) => {
    const value = Object.hasOwn(plaintext, field.name)
      ? plaintext[field.name]
      : undefined;
    return typeof value === "string" && value !== "";
  });
}

function hostPrefixFieldsOf(auth: NonNullable<Provider["auth"]>): Set<string> {
  const fields = new Set<string>();
  const collect = (template: string) => {
    for (const match of template.matchAll(/\{([^{}]*)\}/g)) {
      if (match[1] !== undefined) fields.add(match[1]);
    }
  };
  for (const injection of auth.inject ?? []) {
    if (injection.in === "host" && injection.mode !== "replace") {
      collect(injection.value);
    }
  }
  if (auth.tokenExchange?.hostPrefix !== undefined) {
    collect(auth.tokenExchange.hostPrefix);
  }
  return fields;
}

function secretProblem(
  secret: Secret,
  auth: NonNullable<Provider["auth"]>,
): string | undefined {
  const plaintext = Redacted.value(secret);
  const given = Object.keys(plaintext);
  const expected = new Set<string>();
  const hostPrefixFields = hostPrefixFieldsOf(auth);
  for (const field of auth.fields) {
    expected.add(field.name);
    const value = Object.hasOwn(plaintext, field.name)
      ? plaintext[field.name]
      : undefined;
    if (typeof value !== "string" || value === "")
      return `Missing field: ${field.name}`;
    if (value.length > SECRET_FIELD_LIMIT)
      return `Field too long: ${field.name}`;
    if (
      field.options !== undefined &&
      !field.options.some((option) => option.value === value)
    )
      return `Invalid value for ${field.name}`;
    if (hostPrefixFields.has(field.name)) {
      try {
        encodeHostLabel(value);
      } catch {
        return `Invalid value for ${field.name}: enter only the subdomain label (letters, digits, and hyphens)`;
      }
    }
  }
  const extra = given.find((field) => !expected.has(field));
  return extra === undefined ? undefined : `Unknown field: ${extra}`;
}

/** Whether an address is the provider's base address or below it. */
function within(url: string, hosts: readonly string[]): boolean {
  const address = parseAddress(url);
  if (address === undefined) return false;
  const target = address.origin + address.path.replace(/\/$/, "");
  return hosts.some((base) => target === base || target.startsWith(`${base}/`));
}

// `encode` is typed as returning any buffer kind; the ports require an ordinary one, so the bytes
// are copied into it.
function utf8(text: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(encoder.encode(text));
}

// A JSON array, so no value can run into the next by containing a separator.
function dataKeyContext(teamId: string): Uint8Array<ArrayBuffer> {
  return utf8(JSON.stringify(["duang.data-key.v1", teamId]));
}

function secretContext(
  teamId: string,
  ref: string,
  provider: string,
  scope: string,
): Uint8Array<ArrayBuffer> {
  return utf8(
    JSON.stringify(["duang.secret.v2", teamId, ref, provider, scope]),
  );
}

function oauthAppContext(teamId: string, app: string): Uint8Array<ArrayBuffer> {
  return utf8(JSON.stringify(["duang.oauth-app.v1", teamId, app]));
}

/** Why a request failed to leave: no connection could be made, so the provider cannot have acted. */
const NEVER_LEFT = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
]);

/**
 * Whether a request that failed to be sent never reached the provider, by the code of the error
 * that `fetch` wraps (`fetch failed`). Anything else, a timeout above all, is a request that may
 * have been read by the provider.
 */
function neverLeft(error: unknown): boolean {
  for (let one = error, depth = 0; one instanceof Error && depth < 3; depth++) {
    const { code } = one as { code?: unknown };
    if (typeof code === "string" && NEVER_LEFT.has(code)) return true;
    one = one.cause;
  }
  return false;
}
