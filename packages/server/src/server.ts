import { createCimdClientDiscovery } from "@better-auth/cimd";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";
import apiContract from "@duang-ai/api/openapi";
import { type Context, Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { type CallRouteServices, callRoutes } from "./calls/api";
import type { Procurement } from "./calls/procurement";
import { reportedKeeping } from "./calls/reported-results";
import type { ResultStore } from "./calls/result-store";
import {
  callersOf,
  callStorage,
  providerObservations,
  teamActivity,
} from "./calls/storage";
import { teamCallRoutes } from "./calls/team-api";
import {
  type ConnectionRouteServices,
  connectionRoutes,
} from "./connections/api";
import { connectionApprovalRoutes } from "./connections/approvals/api";
import type { ConnectionApprovalServices } from "./connections/approvals/approval";
import { connectionApprovalStorage } from "./connections/approvals/storage";
import { connectionLinkRoutes } from "./connections/links/api";
import type { ConnectionLinkServices } from "./connections/links/link";
import { connectionLinkStorage } from "./connections/links/storage";
import { connectionUsage } from "./connections/provider-usage";
import { reportedRemoval } from "./connections/secret-disposal";
import { connectionStorage } from "./connections/storage";
import type { DeploymentAccounts } from "./credentials/deployment-accounts";
import { appFor, type OAuthApps } from "./credentials/oauth";
import type { KeyWrapper } from "./credentials/secret-store";
import { secretStorage } from "./credentials/storage";
import { createVault } from "./credentials/vault";
import { discoveryRoutes } from "./discovery/api";
import { capabilityRoutes } from "./discovery/capabilities-api";
import type { DiscoveryServices } from "./discovery/find";
import { healthReader } from "./discovery/health";
import { providerRoutes } from "./discovery/providers-api";
import {
  type CapabilityOrder,
  checkCapabilityOrder,
} from "./lib/capability-order";
import type { Database } from "./lib/database";
import { errorFields, type ReportFailure } from "./lib/diagnostics";
import { mcpRoutes } from "./mcp/api";
import { createMcpEndpoint } from "./mcp/endpoint";
import { resourceMetadata, resourceMetadataUrl } from "./mcp/resource-metadata";
import { tools } from "./mcp/tools";
import { type CatalogContents, loadCatalog } from "./providers/contents";
import { customProviderRoutes } from "./providers/custom/api";
import type {
  AddressProbe,
  CustomProviderServices,
} from "./providers/custom/registry";
import { customProviderStorage } from "./providers/custom/storage";
import type { DestinationPolicy } from "./providers/destination";
import { connectableProviders } from "./providers/directory";
import { nativeProviders, providerDirectory } from "./providers/team-directory";
import { teamRoutes } from "./teams/api";
import {
  type AuthPlugins,
  type AuthSettings,
  authFactory,
  consoleOrigins,
  signInMethods,
} from "./teams/auth";
import type { Authenticator } from "./teams/authenticator";
import {
  type CallerChecks,
  type CallerEnvironment,
  callerChecks,
  teamErrors,
} from "./teams/caller-api";
import { withClientAddress } from "./teams/client-address";
import { deviceRoutes } from "./teams/devices/api";
import type { DeviceKeys } from "./teams/devices/device";
import { deviceKeyRoutes } from "./teams/devices/key-api";
import { grantRoutes } from "./teams/grants/api";
import { MCP_SCOPES, mcpResource } from "./teams/grants/auth";
import { teamGrantRoutes } from "./teams/grants/team-api";
import { keyRoutes } from "./teams/keys/api";
import type { MailSender } from "./teams/mail";
import { teamServices } from "./teams/services";
import { signInRoutes } from "./teams/sign-in-api";
import { allowRateLimited, teamNameOf } from "./teams/storage";
import type { Teams } from "./teams/team";

/** What the server needs from where it runs. Each app that hosts it builds these there. */
export interface ServerOptions {
  readonly auth: AuthSettings;
  /**
   * The database one request uses. The app that hosts the server decides how a connection is made, whether it is
   * shared, and when it is closed.
   */
  readonly database: () => Promise<Database>;
  /**
   * Sends sign-in codes and invitations. Without it people sign in with a password, or an OAuth
   * app, and whoever invites passes the invitation's link on.
   */
  readonly mail?: MailSender;
  /** Plugins the deployment adds to Better Auth; see `AuthPlugins`. */
  readonly authPlugins?: AuthPlugins;
  /**
   * Fetches the document an MCP client names itself by, when it gives a URL as its `client_id`
   * (a Client ID Metadata Document). It must resolve a name once, refuse every address that is not
   * public, connect to the address it checked and follow no redirect, as
   * `fetchClientMetadataResource` of `@duang-ai/server/node` does. Without it, a client
   * registers itself instead.
   */
  readonly clientMetadataFetch?: ClientMetadataResourceFetch;
  /** How many tools one key or grant may use through MCP in a minute; 300 unless given. */
  readonly mcpToolCallsPerMinute?: number;
  /**
   * Whether the link of a user action (`top_up`, `connect_account`) is kept from the client of
   * this MCP request, which is told what the call needs and given no link. For a deployment listed
   * where a client does not allow some kind of link; none is withheld unless given.
   */
  readonly mcpWithholdLink?: (
    request: Request,
    action: { readonly kind: string },
  ) => boolean;
  /** Where what providers returned is kept for a day, for a call to be read again. */
  readonly results: ResultStore;
  /** Signs the cursors for the next page of an operation, which only this deployment can open. */
  readonly cursorKey: CryptoKey;
  /** Seals each team's data key: a key the deployment holds, or a KMS. */
  readonly keyWrapper: KeyWrapper;
  /** Where a request to a provider may go. */
  readonly destinations: DestinationPolicy;
  /** Sends a request to a provider, with its credential already in it. */
  readonly fetch: (request: Request) => Promise<Response>;
  /** Whether a custom provider's address answers when a member registers it. */
  readonly probe: AddressProbe;
  /**
   * The address a request comes from, which only the app that hosts the server can tell, from the
   * connection and the proxies it trusts. The limits on sign-in are counted by it, so a client must
   * not be able to choose it.
   */
  readonly clientAddress: (context: Context) => string;
  /**
   * The providers and capabilities calls can name. The ones that ship with the server are in
   * `@duang-ai/server/catalog`. They are not a default, so that a server of a few providers does
   * not load them all.
   */
  readonly catalog: CatalogContents;
  /**
   * For a capability, the providers a call asks, in order. Without it, or for a capability it does
   * not have, they are asked in the order of the providers. It has to fit the catalog: each
   * capability in it names every provider that serves it, and the server does not start if one does
   * not.
   */
  readonly capabilityOrder?: CapabilityOrder;
  /**
   * The apps this deployment registered with providers' authorization servers, by the name a
   * definition's `oauth.app` gives. A provider authorized with OAuth through an app the deployment
   * does not have is not offered at all, so nobody is sent to connect what cannot be connected.
   */
  readonly oauthApps?: OAuthApps;
  /**
   * How the deployment serves teams with its own supplier accounts and charges them for it.
   * Without it a call is served only by a team's own connections and free routes.
   */
  readonly procurement?: Procurement<Database> & DeploymentAccounts;
  /** The clock calls are timed by, in milliseconds; the system clock by default. */
  readonly now?: () => number;
  readonly report: ReportFailure;
  /** Low-cardinality transport and schema classifications for native team-paid calls. */
  readonly observeNativeSchema?: NonNullable<
    CallRouteServices<Database>["execution"]["observeNativeSchema"]
  >;
}

/**
 * The server as an HTTP application. A deployment may add its own routes to `app`, behind the
 * same checks as the server's own.
 */
export interface Server {
  readonly app: Hono<CallerEnvironment>;
  readonly checks: CallerChecks;
  /**
   * Answers a request to the admin plugin under `/api/auth/admin/`, in one transaction, when the
   * deployment has administrators. The server serves none of these paths itself: which of them
   * are served, and to whom, is up to the app that hosts it.
   */
  readonly administer: ((context: Context) => Promise<Response>) | undefined;
  /**
   * Answers a request to Better Auth, for an endpoint of a plugin the deployment added with
   * `authPlugins`. The server serves none of a plugin's endpoints itself: the app that hosts it
   * names the paths it serves, and puts this behind them, as `app.all("/api/auth/report/*", answerAuth)`.
   */
  readonly answerAuth: (context: Context) => Promise<Response>;
}

/** Everything one request may use, over the database it was given. */
interface RequestServices {
  readonly db: Database;
  readonly authenticator: Authenticator;
  readonly teams: Teams;
  readonly devices: DeviceKeys;
  readonly signIn: (request: Request) => Promise<Response>;
  readonly administer: (request: Request) => Promise<Response>;
  readonly connections: ConnectionRouteServices;
  readonly links: ConnectionLinkServices;
  readonly approvals: ConnectionApprovalServices;
  readonly calls: CallRouteServices<Database>;
  readonly discovery: DiscoveryServices;
  readonly customProviders: CustomProviderServices;
}

export function createServer(options: ServerOptions): Server {
  const {
    auth,
    mail,
    results,
    cursorKey,
    keyWrapper,
    destinations,
    fetch,
    probe,
    report,
  } = options;

  // Made once, so that what it has fetched, and how often it may fetch, outlasts a request.
  const clientDiscovery =
    options.clientMetadataFetch === undefined
      ? undefined
      : createCimdClientDiscovery({
          fetchClientMetadataResource: options.clientMetadataFetch,
          metadataProfile: "mcp-2026-07-28",
        });
  const authOn = authFactory(auth, mail, options.authPlugins, clientDiscovery);
  // What an MCP client's access token is for.
  const resource = mcpResource(auth.baseURL);
  const oauthApps = options.oauthApps ?? {};
  const { procurement } = options;
  const given = options.catalog;
  const offered = given.providers.filter(
    (provider) =>
      provider.auth?.oauth === undefined ||
      provider.auth.oauth.clientOwnership === "team" ||
      provider.auth.oauth.allowApiKey ||
      provider.auth.tokenExchange !== undefined ||
      appFor(oauthApps, provider.auth.oauth) !== undefined,
  );
  // The lists are kept as they were given when all are offered, so that a catalog loaded once is
  // the one every server of them has.
  const contents =
    offered.length === given.providers.length
      ? given
      : { providers: offered, capabilities: given.capabilities };
  const catalog = loadCatalog(contents);
  checkCapabilityOrder(catalog, options.capabilityOrder ?? {});
  // Made once, so that what it has read of a provider outlasts a request.
  const health = healthReader({
    catalog: new Set(given.providers.map((provider) => provider.name)),
    read: async (provider, since, limit) =>
      providerObservations(await options.database())(provider, since, limit),
    ...(options.now === undefined ? {} : { now: options.now }),
  });

  async function open(): Promise<RequestServices> {
    const db = await options.database();
    const connections = connectionStorage(db);
    const customProviders = customProviderStorage(db);
    const directory = providerDirectory(contents.providers, customProviders);
    // Only this function opens a secret; everything else is given the three methods that never
    // return one.
    const vault = createVault({
      store: secretStorage(db),
      keyWrapper,
      providers: directory,
      destinations,
      fetch,
      oauthApps,
      ...(procurement === undefined
        ? {}
        : { deploymentSecret: (provider) => procurement.secret(provider) }),
      ...(options.now === undefined ? {} : { now: options.now }),
    });
    const credentials = {
      store: vault.store,
      send: vault.send,
      sendAnonymous: vault.sendAnonymous,
      sendWithDeploymentAccount: vault.sendWithDeploymentAccount,
      remove: reportedRemoval(vault.remove, report).remove,
      getTeamOAuthApp: vault.getTeamOAuthApp,
    };
    const links: ConnectionLinkServices = {
      links: connectionLinkStorage(db),
      connections,
      credentials,
      providers: connectableProviders(
        directory,
        (oauth) => appFor(oauthApps, oauth) !== undefined,
      ),
    };
    const approvals: ConnectionApprovalServices = {
      approvals: connectionApprovalStorage(db),
      links: links.links,
      connections,
      credentials: {
        authorizationUrl: vault.authorizationUrl,
        authorize: vault.authorize,
        remove: credentials.remove,
        setTeamOAuthApp: vault.setTeamOAuthApp,
        getTeamOAuthApp: vault.getTeamOAuthApp,
        deleteTeamOAuthApp: vault.deleteTeamOAuthApp,
      },
      providers: links.providers,
      // The console's page, which hands what the provider sent back to the server: a deployment
      // registers this one address with each authorization server.
      redirectUri: `${auth.appOrigin}/connect/callback`,
      ...(options.now === undefined ? {} : { now: options.now }),
    };
    const team = teamServices(db, authOn, resource, mail !== undefined);
    return {
      db,
      authenticator: team.authenticator,
      teams: team.teams,
      devices: team.devices,
      signIn: team.auth,
      administer: team.administer,
      connections: { connections, credentials },
      links,
      approvals,
      calls: {
        execution: {
          calls: callStorage(db),
          ...(options.observeNativeSchema === undefined
            ? {}
            : { observeNativeSchema: options.observeNativeSchema }),
          results: reportedKeeping(results, report),
          connections,
          catalog,
          ...(options.capabilityOrder === undefined
            ? {}
            : { capabilityOrder: options.capabilityOrder }),
          nativeProviders: async (teamId) =>
            nativeProviders(await directory.list(teamId)),
          cursorKey,
          credentials,
          // Everything but the deployment's secrets, which only the vault is given.
          ...(procurement === undefined
            ? {}
            : {
                procurement: {
                  offers: (given) => procurement.offers(given),
                  ...(procurement.billsConnection === undefined
                    ? {}
                    : {
                        billsConnection: (given) =>
                          procurement.billsConnection?.(given) ?? false,
                      }),
                  price: (given) => procurement.price(given),
                  reserve: (given) => procurement.reserve(given),
                  charge: (given) => procurement.charge(given),
                  settle: (given, settleOptions) =>
                    procurement.settle(given, settleOptions),
                  balance: (teamId) => procurement.balance(teamId),
                  ...(procurement.isDegraded === undefined
                    ? {}
                    : {
                        isDegraded: (provider) =>
                          procurement.isDegraded?.(provider) ?? false,
                      }),
                  ...(procurement.onAccountFailure === undefined
                    ? {}
                    : {
                        onAccountFailure: (given) =>
                          procurement.onAccountFailure?.(given),
                      }),
                  ...(procurement.onAccountSuccess === undefined
                    ? {}
                    : {
                        onAccountSuccess: (given) =>
                          procurement.onAccountSuccess?.(given),
                      }),
                },
              }),
          ...(options.now === undefined ? {} : { now: options.now }),
          failed: (event, error) => report(event, errorFields(error)),
        },
        links,
        callers: callersOf(db),
        activity: (teamId, at) =>
          teamActivity(
            db,
            teamId,
            at,
            (provider, key) =>
              catalog
                .provider(provider)
                ?.operations.find((op) => op.key === key)?.name,
          ),
      },
      discovery: {
        providers: directory,
        connections,
        capabilities: catalog.capabilities,
        ...(options.capabilityOrder === undefined
          ? {}
          : { capabilityOrder: options.capabilityOrder }),
        cursorKey,
        health,
        team: async (teamId) => {
          const name = await teamNameOf(db)(teamId);
          if (name === undefined) return undefined;
          // A balance that cannot be read is left out, as a call leaves it out: the name is still told.
          const balance = await procurement
            ?.balance(teamId)
            .catch(() => undefined);
          return { name, ...(balance === undefined ? {} : { balance }) };
        },
        ...(procurement === undefined
          ? {}
          : {
              offers: (given) => procurement.offers(given),
              ...(procurement.billsConnection === undefined
                ? {}
                : {
                    billsConnection: (given) =>
                      procurement.billsConnection?.(given) ?? false,
                  }),
              price: (given) => procurement.price(given),
            }),
        ...(options.now === undefined ? {} : { now: options.now }),
      },
      customProviders: {
        store: customProviders,
        // Every name the catalog has is taken, whether or not this deployment offers it, so that
        // registering an app later cannot meet a team's provider of the same name.
        catalogProviders: given.providers,
        probe,
        destinations,
        usage: connectionUsage(connections),
      },
    };
  }

  // Opened on first use, so a request no route serves opens no database connection.
  const opened = new WeakMap<Request, Promise<RequestServices>>();
  function servicesFor(request: Request): Promise<RequestServices> {
    let services = opened.get(request);
    if (services === undefined) {
      services = open();
      opened.set(request, services);
    }
    return services;
  }
  const servicesOf = (context: Context) => servicesFor(context.req.raw);
  // What Better Auth answers is answered with the address the app that hosts the server tells.
  const signInOf = async (context: Context) => {
    const signIn = (await servicesOf(context)).signIn;
    return (request: Request) =>
      signIn(withClientAddress(request, options.clientAddress(context)));
  };

  const checks = callerChecks({
    trustedOrigins: [auth.baseURL, ...consoleOrigins(auth)],
    services: servicesOf,
  });
  const app = new Hono<CallerEnvironment>();
  app.onError((error, context) => {
    if (!context.req.path.startsWith("/v1/")) throw error;
    if (!(error instanceof HTTPException)) throw error;
    if (!error.res && error.status === 400)
      return context.json({ error: "invalid_request" }, 400);
    return error.getResponse();
  });
  app.notFound((context) => context.json({ error: "not_found" }, 404));
  app.use("*", async (context, next) => {
    await next();
    context.header("cache-control", "no-store");
    context.header("x-content-type-options", "nosniff");
  });
  // A console served from another origin than the server, as at `dash.example.com` for a server at
  // `api.example.com`, may call the server with its person's cookie, and no other origin may: the
  // answer names the origin the request comes from when it is one of the console's, never `*`, and
  // never an origin the request merely claims. When the console is served by the server itself
  // there is nothing to allow.
  const fromOrigins = consoleOrigins(auth).filter(
    (origin) => origin !== new URL(auth.baseURL).origin,
  );
  if (fromOrigins.length > 0) {
    const fromConsole = cors({
      origin: (requested) =>
        fromOrigins.includes(requested) ? requested : null,
      credentials: true,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      allowHeaders: ["content-type"],
      maxAge: 600,
    });
    app.use("/api/*", fromConsole);
    app.use("/v1/*", fromConsole);
  }

  app.route("/", signInRoutes(signInOf, signInMethods(auth, mail)));
  app.route("/", grantRoutes(signInOf));
  app.route("/", deviceRoutes(signInOf));
  app.route(
    "/",
    teamRoutes(checks, {
      teams: async (context) => (await servicesOf(context)).teams,
      allowPreview: async (context) =>
        allowRateLimited(
          (await servicesOf(context)).db,
          `invitation-preview:${options.clientAddress(context)}`,
          {
            windowMs: 60_000,
            max: 30,
            ...(options.now === undefined ? {} : { now: options.now() }),
          },
        ),
    }),
  );
  app.route(
    "/",
    keyRoutes(
      checks,
      async (context) => (await servicesOf(context)).discovery.team,
    ),
  );
  app.route(
    "/",
    deviceKeyRoutes(
      checks,
      async (context) => (await servicesOf(context)).devices,
    ),
  );
  app.route("/", teamGrantRoutes(checks));
  app.route(
    "/",
    connectionRoutes(
      checks,
      async (context) => (await servicesOf(context)).connections,
    ),
  );
  app.route(
    "/",
    connectionLinkRoutes(
      checks,
      async (context) => (await servicesOf(context)).links,
      auth.appOrigin,
    ),
  );
  app.route(
    "/",
    connectionApprovalRoutes(
      checks,
      async (context) => {
        const services = await servicesOf(context);
        return { approvals: services.approvals, links: services.links };
      },
      auth.appOrigin,
    ),
  );
  app.route(
    "/",
    callRoutes(checks, async (context) => (await servicesOf(context)).calls, {
      appOrigin: auth.appOrigin,
      problemBaseUrl: problemBaseUrl(auth.baseURL),
      report,
    }),
  );
  app.route(
    "/",
    teamCallRoutes(
      checks,
      async (context) => (await servicesOf(context)).calls,
    ),
  );
  app.route(
    "/",
    discoveryRoutes(
      checks,
      async (context) => (await servicesOf(context)).discovery,
      { problemBaseUrl: problemBaseUrl(auth.baseURL) },
    ),
  );
  app.route(
    "/",
    providerRoutes(
      checks,
      async (context) => (await servicesOf(context)).discovery,
    ),
  );
  app.route(
    "/",
    capabilityRoutes(
      checks,
      async (context) => (await servicesOf(context)).discovery,
    ),
  );
  // The tools are asked for as the key or the grant that connected, through the routes above.
  app.route(
    "/",
    mcpRoutes(
      createMcpEndpoint({
        name: "duang",
        version: apiContract.info.version,
        tools: tools(apiContract),
        forward: async (request) => app.fetch(request),
        authenticate: async (token, request) => {
          const agent = await (await servicesFor(request)).authenticator.agent(
            token,
          );
          return agent === undefined ? undefined : { id: agent.keyId };
        },
        withinLimit: async (caller, request) =>
          allowRateLimited(
            (await servicesFor(request)).db,
            `mcp-tools:${caller}`,
            {
              windowMs: 60_000,
              max: options.mcpToolCallsPerMinute ?? 300,
              ...(options.now === undefined ? {} : { now: options.now() }),
            },
          ),
        ...(options.mcpWithholdLink === undefined
          ? {}
          : { withholdLink: options.mcpWithholdLink }),
        ...(options.now === undefined ? {} : { now: options.now }),
        secret: auth.betterAuthSecret,
        origins: [
          new URL(auth.baseURL).hostname,
          new URL(auth.appOrigin).hostname,
        ],
        authorization: {
          resourceMetadataUrl: resourceMetadataUrl(resource),
          scopes: MCP_SCOPES,
        },
      }),
      resourceMetadata({
        resource,
        issuer: new URL("/api/auth", auth.baseURL).href,
        scopes: MCP_SCOPES,
      }),
    ),
  );
  app.route(
    "/",
    customProviderRoutes(
      checks,
      async (context) => (await servicesOf(context)).customProviders,
    ),
  );
  async function administer(context: Context): Promise<Response> {
    if (!context.req.path.startsWith("/api/auth/admin/"))
      return context.json({ error: "not_found" }, 404);
    try {
      return await (await servicesOf(context)).administer(
        withClientAddress(context.req.raw, options.clientAddress(context)),
      );
    } catch (error) {
      const translated = error instanceof Error ? teamErrors(error) : undefined;
      if (translated === undefined) throw error;
      return translated.getResponse();
    }
  }

  return {
    app,
    checks,
    administer: auth.administration ? administer : undefined,
    answerAuth: async (context) => (await signInOf(context))(context.req.raw),
  };
}

// Problem types are addresses under this deployment when it is served over HTTPS; a local
// deployment on plain HTTP names them under a placeholder host, since a type is an identifier and
// callers do not fetch it.
function problemBaseUrl(origin: string): string {
  return origin.startsWith("https://")
    ? `${origin}/errors`
    : "https://duang.example/errors";
}
