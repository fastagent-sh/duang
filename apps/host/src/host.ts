import { join } from "node:path";
import {
  authFactory,
  createServer,
  cursorKey,
  ensureAdministrator,
  errorFields,
  headProbe,
  localKeyWrapper,
  PUBLIC_DESTINATIONS,
  type ReportFailure,
} from "@duang-ai/server";
import {
  catalogCapabilities,
  catalogProviders,
} from "@duang-ai/server/catalog";
import {
  clientAddress,
  directoryResults,
  fetchClientMetadataResource,
  openConnections,
  publicFetch,
  webProxy,
} from "@duang-ai/server/node";
import { type ServerType, serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { serveAdministration } from "./administration";
import type { HostSettings } from "./settings";

const SWEEP_EVERY_MS = 60 * 60 * 1000;
const HEALTH_PATH = "/healthz";
const HEALTH_TIMEOUT_MS = 2000;

export interface Host {
  /** The port it listens on, which is the one asked for unless that was 0. */
  readonly port: number;
  /** Stops taking requests, lets the ones under way finish, then closes the database. */
  close(): Promise<void>;
}

/** The server on this machine: its database, its results on disk and its port. */
export async function startHost(
  settings: HostSettings,
  {
    migrationsFolder,
    report,
  }: {
    migrationsFolder: string;
    report: ReportFailure;
  },
): Promise<Host> {
  const connections = await openConnections(
    settings.databaseURL,
    migrationsFolder,
    report,
  );
  try {
    if (settings.administrator)
      await ensureAdministrator(
        connections.db,
        authFactory(settings.auth, undefined),
        settings.administrator,
      );
    const results = directoryResults(join(settings.dataDir, "results"));
    await results.sweep();
    const sweeping = setInterval(() => {
      results
        .sweep()
        .catch((error: unknown) =>
          report("results_sweep_failed", errorFields(error)),
        );
    }, SWEEP_EVERY_MS);
    sweeping.unref();

    const outbound = publicFetch(PUBLIC_DESTINATIONS);
    const server = createServer({
      catalog: {
        providers: catalogProviders,
        capabilities: catalogCapabilities,
      },
      auth: settings.auth,
      clientMetadataFetch: fetchClientMetadataResource,
      // The address is read from the connection, and from the proxies that are trusted to say.
      clientAddress: (context) =>
        clientAddress(
          getConnInfo(context).remote.address ?? "",
          context.req.header("x-forwarded-for") ?? null,
          settings.trustedProxies,
        ),
      database: async () => connections.db,
      results,
      cursorKey: await cursorKey(settings.cursorSecret),
      keyWrapper: await localKeyWrapper(settings.credentialKeys),
      destinations: PUBLIC_DESTINATIONS,
      fetch: outbound,
      probe: headProbe(outbound),
      oauthApps: settings.oauthApps,
      report,
    });
    serveAdministration(server);
    const showPages =
      settings.webOrigin === undefined
        ? undefined
        : webProxy(settings.webOrigin);

    const listening = await new Promise<ServerType>((resolve, reject) => {
      const http = serve(
        {
          port: settings.port,
          // The platform's Request and Response stay as they are for everything else in the process.
          overrideGlobalObjects: false,
          async fetch(request, env) {
            if (
              request.method === "GET" &&
              new URL(request.url).pathname === HEALTH_PATH
            ) {
              // Whether this process can take requests, which needs the database; the server
              // knows nothing of it, and nobody has to sign in to ask.
              const ready = await connections.answers(HEALTH_TIMEOUT_MS);
              if (!ready) report("health_check_failed");
              return Response.json(
                { status: ready ? "ok" : "unavailable" },
                { status: ready ? 200 : 503 },
              );
            }
            const page = await showPages?.(request);
            if (page !== undefined) return page;
            try {
              return await server.app.fetch(request, env);
            } catch (error) {
              // What the server does not answer for is reported here, with no detail for the
              // caller. The server's own error handling stays as it is.
              report("request_failed", errorFields(error));
              return Response.json({ error: "internal" }, { status: 500 });
            }
          },
        },
        () => resolve(http),
      );
      http.once("error", reject);
    });
    const address = listening.address();
    return {
      port:
        typeof address === "object" && address ? address.port : settings.port,
      async close() {
        clearInterval(sweeping);
        await new Promise<void>((resolve, reject) =>
          listening.close((error) => (error ? reject(error) : resolve())),
        );
        await connections.close();
      },
    };
  } catch (error) {
    await connections.close();
    throw error;
  }
}
