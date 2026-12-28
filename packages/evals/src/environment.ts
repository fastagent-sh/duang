import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { createServer as listenOn } from "node:net";
import { join } from "node:path";
import {
  authFactory,
  createServer,
  cursorKey,
  ensureAdministrator,
  localKeyWrapper,
  PUBLIC_DESTINATIONS,
} from "@duang-ai/server";
import {
  catalogCapabilities,
  catalogProviders,
} from "@duang-ai/server/catalog";
import { serve } from "@hono/node-server";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { closablePool } from "./pool";
import { loadRecordings, type Outbound, replay } from "./replay";

const ADMIN_URL =
  process.env.TEST_DATABASE_URL ??
  "postgres://postgres:postgres@127.0.0.1:5432/postgres";
const ADMIN = { email: "evals@example.test", password: "evals-password-123" };

/** What an evaluation starts from: who the team has connected, and what the providers answer. */
export interface Scenario {
  /** The providers the team has connected an account of. */
  readonly connected: readonly string[];
  /** A provider's answer that no recording has, asked before the recordings are. */
  readonly respond?: (request: Request) => Response | undefined;
}

/** A running duang server, a team with a key, and providers that answer from what was recorded. */
export interface Environment {
  /** Where the server is, as an agent is told. */
  readonly origin: string;
  /** A key of the team's, which is all an agent is given. */
  readonly key: string;
  /** What was asked of the providers, in order. */
  readonly outbound: readonly Outbound[];
  /** The calls the team has made, as its key lists them, newest first. */
  calls(): Promise<CallSeen[]>;
  stop(): Promise<void>;
}

/** What the team's list of calls says of one. */
export interface CallSeen {
  readonly state: string;
  readonly capability?: string;
  readonly operation?: string;
  /** Where a person is sent, for a call that needs one to act. */
  readonly user_action?: { readonly url: string };
  readonly attempts?: readonly {
    readonly provider: string;
    readonly state: string;
  }[];
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = listenOn();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() =>
        typeof address === "object" && address !== null
          ? resolve(address.port)
          : reject(new Error("No port was given")),
      );
    });
  });
}

/** A database of its own, migrated, so that one run shares nothing with another. */
async function createDatabase(): Promise<{
  url: string;
  drop(): Promise<void>;
}> {
  const name = `duang_eval_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  const drop = async () => {
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.end();
  };
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(ADMIN_URL);
    url.pathname = `/${name}`;
    const client = new Client({ connectionString: url.toString() });
    await client.connect();
    try {
      const server = createRequire(import.meta.url).resolve(
        "@duang-ai/server/package.json",
      );
      await migrate(drizzle({ client }), {
        migrationsFolder: join(server, "..", "migrations"),
      });
    } finally {
      await client.end();
    }
    return { url: url.toString(), drop };
  } catch (error) {
    await drop();
    throw error;
  }
}

function cookieOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

/**
 * Starts the server over a database of its own, with a team that has connected the providers the
 * scenario names, and a key for that team. The providers answer from `providersRoot`'s recordings.
 */
export async function startEnvironment(
  scenario: Scenario,
  providersRoot: string,
): Promise<Environment> {
  const database = await createDatabase();
  const connections = closablePool(database.url, (error) =>
    console.error(
      JSON.stringify({
        event: "database_connection_error",
        message: error.message,
      }),
    ),
  );
  const pool = connections.pool;
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const auth = {
    baseURL: origin,
    appOrigin: origin,
    betterAuthSecret: randomBytes(32).toString("hex"),
    passwordSignIn: true,
    administration: true,
  };
  const kept = new Map<string, string>();
  const providers = replay(loadRecordings(providersRoot), {
    ...(scenario.respond === undefined ? {} : { respond: scenario.respond }),
  });
  const db = drizzle({ client: pool });
  await ensureAdministrator(db, authFactory(auth, undefined), ADMIN);
  const server = createServer({
    // Everything here comes from this machine.
    clientAddress: () => "127.0.0.1",
    catalog: {
      providers: catalogProviders,
      capabilities: catalogCapabilities,
    },
    auth,
    database: async () => db,
    results: {
      async put(teamId, callId, content) {
        kept.set(JSON.stringify([teamId, callId]), JSON.stringify(content));
      },
      async get(teamId, callId) {
        const value = kept.get(JSON.stringify([teamId, callId]));
        return value === undefined ? undefined : JSON.parse(value);
      },
    },
    cursorKey: await cursorKey(randomBytes(32)),
    keyWrapper: await localKeyWrapper(
      `k1:${randomBytes(32).toString("base64")}`,
    ),
    destinations: PUBLIC_DESTINATIONS,
    fetch: providers.fetch,
    probe: { reachable: async () => true },
    report: (event, fields = {}) =>
      console.error(JSON.stringify({ event, ...fields })),
  });
  const listening = await new Promise<ReturnType<typeof serve>>((resolve) => {
    const http = serve(
      {
        port,
        hostname: "127.0.0.1",
        overrideGlobalObjects: false,
        fetch: (request) => server.app.fetch(request),
      },
      () => resolve(http),
    );
  });
  const stop = async () => {
    await new Promise<void>((resolve) => listening.close(() => resolve()));
    await connections.close();
    await database.drop();
  };

  try {
    const send = async (
      method: string,
      path: string,
      body: unknown,
      cookie?: string,
    ) => {
      const response = await fetch(origin + path, {
        method,
        headers: {
          origin,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(cookie === undefined ? {} : { cookie }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok)
        throw new Error(`${method} ${path} answered ${response.status}`);
      return response;
    };
    const signedIn = await send("POST", "/api/auth/sign-in/email", ADMIN);
    const cookie = cookieOf(signedIn);
    const team = (await (
      await send("POST", "/v1/teams", { name: "evaluation" }, cookie)
    ).json()) as { id: string };
    const made = (await (
      await send("POST", `/v1/teams/${team.id}/keys`, { name: "agent" }, cookie)
    ).json()) as { key: string };
    for (const provider of scenario.connected) {
      const def = catalogProviders.find((one) => one.name === provider);
      const authFields =
        def !== undefined &&
        "auth" in def &&
        def.auth !== undefined &&
        "fields" in def.auth &&
        Array.isArray(def.auth.fields) &&
        def.auth.fields.length > 0
          ? def.auth.fields
          : ["key"];
      const secret = Object.fromEntries(
        authFields.map((field) => [
          field,
          `evaluation-${field}-of-${provider}`,
        ]),
      );
      const link = (await (
        await send(
          "POST",
          `/v1/teams/${team.id}/connection-links`,
          { provider },
          cookie,
        )
      ).json()) as { url: string };
      await send(
        "POST",
        `/v1/connection-links/${link.url.slice(link.url.lastIndexOf("/") + 1)}/api-key`,
        { secret },
        cookie,
      );
    }
    const calls = async (): Promise<CallSeen[]> => {
      const response = await fetch(`${origin}/v1/calls?limit=100`, {
        headers: { authorization: `Bearer ${made.key}` },
      });
      if (!response.ok)
        throw new Error(`Listing calls answered ${response.status}`);
      return ((await response.json()) as { calls: CallSeen[] }).calls;
    };
    return { origin, key: made.key, outbound: providers.outbound, calls, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
