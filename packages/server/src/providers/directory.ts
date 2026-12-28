import type {
  AuthField,
  Provider,
  ProviderAuth,
} from "@duang-ai/engine/definition";
import type { ListedCustomProvider } from "./custom/registry";

/**
 * Where a definition came from. `catalog` is code shipped with the server, which nothing that can
 * write the database can change. `custom` was registered by a team and read from the database, so
 * it is only as trustworthy as whatever can write that table.
 */
export type ProviderSource = "catalog" | "custom";

export interface ResolvedProvider {
  readonly provider: Provider;
  readonly source: ProviderSource;
  readonly registration?: ListedCustomProvider;
}

/**
 * Where the credential service learns what a provider is: its hosts and where its credential
 * goes. The caller of the service is never asked, so it cannot say.
 */
export interface ProviderDirectory {
  find(teamId: string, name: string): Promise<ResolvedProvider | undefined>;
  /** Everything `find` would answer for this team, by name. */
  list(teamId: string): Promise<readonly ResolvedProvider[]>;
}

/** What a person needs to see to decide whether to paste a key. */
export interface ConnectableProvider {
  readonly name: string;
  /** What the provider is called to a person; its name when it has no better. */
  readonly title: string;
  /** The topics it is under, the first being what it is most about; none for a team's own. */
  readonly topics?: NonNullable<Provider["meta"]>["topics"];
  /** Its mark, as an image address that carries the image, when it has one. */
  readonly logo?: string;
  /** Where to get the secret and what to do there, when the provider says. */
  readonly keySource?: NonNullable<Provider["meta"]>["keySource"];
  /** The parts of the credential to ask for; a single API key is `{ name: "key", secret: true }`. */
  readonly fields: readonly AuthField[];
  /** Whether a member pastes a secret or approves the provider on its own site. */
  readonly kind: "api_key" | "oauth";
  /** True when the provider supports OAuth approval (including dual-mode providers). */
  readonly supportsOAuth: boolean;
  /** True when the provider accepts stored fields (API key or tokenExchange app credentials). */
  readonly supportsApiKey: boolean;
  /** OAuth app metadata when the provider supports OAuth. */
  readonly oauthApp?: {
    readonly app: string;
    readonly ownership: "deployment" | "team";
  };
  /**
   * What an approval must grant for every operation to be served: the scopes the operations need.
   * Empty for a provider whose secret is pasted.
   */
  readonly requiredScopes: readonly string[];
}

/** Providers a team can make a connection to: the catalog's and its own that take a credential. */
export interface ConnectableProviders {
  find(teamId: string, name: string): Promise<ConnectableProvider | undefined>;
  list(teamId: string): Promise<readonly ConnectableProvider[]>;
}

/** Only a provider that takes a credential can be connected, and the page asks for its fields. */
export function connectableProviders(
  directory: ProviderDirectory,
  hasDeploymentOAuthApp?: (
    oauth: NonNullable<ProviderAuth["oauth"]>,
  ) => boolean,
): ConnectableProviders {
  const connectable = (
    provider: ResolvedProvider["provider"] | undefined,
  ): ConnectableProvider | undefined => {
    if (provider?.auth === undefined) return undefined;
    const { oauth, tokenExchange } = provider.auth;
    const dualApiKey = oauth?.allowApiKey === true;
    const oauthAvailable =
      oauth !== undefined &&
      (oauth.clientOwnership === "team" ||
        hasDeploymentOAuthApp === undefined ||
        hasDeploymentOAuthApp(oauth));
    const supportsOAuth =
      oauth !== undefined && (!dualApiKey || oauthAvailable);
    const supportsApiKey =
      oauth === undefined || tokenExchange !== undefined || dualApiKey;
    return {
      name: provider.name,
      title: provider.meta?.title ?? provider.name,
      ...(provider.meta?.topics === undefined
        ? {}
        : { topics: provider.meta.topics }),
      ...(provider.meta?.logo === undefined
        ? {}
        : { logo: provider.meta.logo }),
      ...(provider.meta?.keySource === undefined
        ? {}
        : { keySource: provider.meta.keySource }),
      fields: provider.auth.fields,
      kind: supportsOAuth && tokenExchange === undefined ? "oauth" : "api_key",
      supportsOAuth,
      supportsApiKey,
      ...(oauth === undefined || !supportsOAuth
        ? {}
        : {
            oauthApp: {
              app: oauth.app,
              ownership:
                hasDeploymentOAuthApp?.(oauth) === true
                  ? "deployment"
                  : oauth.clientOwnership,
            },
          }),
      requiredScopes: [
        ...new Set(
          provider.operations.flatMap((operation) => operation.scopes ?? []),
        ),
      ],
    };
  };
  return {
    async find(teamId, name) {
      return connectable((await directory.find(teamId, name))?.provider);
    },
    async list(teamId) {
      return (await directory.list(teamId)).flatMap(({ provider }) => {
        const one = connectable(provider);
        return one === undefined ? [] : [one];
      });
    },
  };
}
