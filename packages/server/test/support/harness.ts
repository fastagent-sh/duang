import {
  createServer,
  cursorKey,
  type Database,
  ensureAdministrator,
  localKeyWrapper,
  PUBLIC_DESTINATIONS,
  type Server,
  type ServerOptions,
} from "@duang-ai/server";
import { Client } from "pg";
import { afterAll, beforeAll } from "vitest";
import type { OAuthApps } from "../../src/credentials/oauth";
import { secretStorage } from "../../src/credentials/storage";
import { createVault } from "../../src/credentials/vault";
import type { CatalogContents } from "../../src/providers/contents";
import type { AddressProbe } from "../../src/providers/custom/registry";
import { customProviderStorage } from "../../src/providers/custom/storage";
import { providerDirectory } from "../../src/providers/team-directory";
import { type AuthSettings, authFactory } from "../../src/teams/auth";
import type { MailMessage, MailSender } from "../../src/teams/mail";
import {
  connect,
  createTestDatabase,
  report,
  type TestDatabase,
} from "./database";
import { DEFAULT_CATALOG } from "./default-catalog";
import { memoryResults } from "./results";

/** The header the harness says a request comes from an address by; `clientAddress` reads it back. */
export const ADDRESS_HEADER = "x-client-address";

export const settings = {
  baseURL: "http://localhost:3000",
  appOrigin: "http://localhost:5173",
  additionalOrigins: ["http://localhost:5174"],
  betterAuthSecret: "integration-test-only-123456789012345678901",
  passwordSignIn: false,
  administration: false,
  github: { clientId: "github-test-client", clientSecret: "test-only" },
  google: { clientId: "google-test-client", clientSecret: "test-only" },
} satisfies AuthSettings;

/** The deployment's key that seals teams' data keys, in tests only. */
export const CREDENTIAL_KEYS = `k1:${btoa(String.fromCharCode(...new Uint8Array(32).fill(3)))}`;

/** What cursors are signed with, in tests only. */
export const CURSOR_SECRET = btoa(
  String.fromCharCode(...new Uint8Array(32).fill(5)),
);

const noSupplier = async (): Promise<Response> => {
  throw new Error("No supplier is reachable from a test");
};

export interface Person {
  readonly email: string;
  /** The cookie header a browser would send back. */
  readonly cookie: string;
  readonly id: string;
}

interface Options {
  readonly cookie?: string;
  /** The client's address, as the app that hosts the server would set it; a fresh one by default. */
  readonly address?: string;
  /** What the browser sends as `Origin`: the console's by default, `null` for none at all. */
  readonly origin?: string | null;
  /** Sent as the body exactly as written, instead of serializing the body argument. */
  readonly raw?: string;
  /** The `Authorization` header, for calls made with a key instead of a session. */
  readonly authorization?: string;
  readonly contentType?: string;
  /** Any other header the client sends. */
  readonly headers?: Readonly<Record<string, string>>;
}

/** Drives the server as an app that hosts it does, against a real database, mail excepted. */
export interface HarnessOptions {
  readonly observeNativeSchema?: ServerOptions["observeNativeSchema"];
  readonly mail?: MailSender;
  /** Whether an address answers; every address does, unless a test says otherwise. */
  readonly probe?: AddressProbe;
  /**
   * The providers and capabilities calls can name: Serper unless a test says. `shippedCatalog()` is
   * the ones that ship, which load all 133 providers.
   */
  readonly catalog?: CatalogContents;
  /** The clock calls are timed by, where a test needs to say how long a supplier took. */
  readonly now?: () => number;
  /** What a supplier answers; no supplier is reachable unless a test says so. */
  readonly fetch?: (request: Request) => Promise<Response>;
  /** A server whose people sign in with a password, which has administrators and no mail. */
  readonly password?: boolean;
  /** The deployment's OAuth apps; none unless a test says so. */
  readonly oauthApps?: OAuthApps;
  /** What the deployment adds to Better Auth; nothing unless a test says so. */
  readonly authPlugins?: ServerOptions["authPlugins"];
  /** What fetches an MCP client's metadata document; none is fetched unless a test says so. */
  readonly clientMetadataFetch?: ServerOptions["clientMetadataFetch"];
  /** How many tools a caller may use through MCP in a minute; the server's own unless a test says. */
  readonly mcpToolCallsPerMinute?: number;
  /** The order a capability asks its providers in; the order of the providers unless a test says so. */
  readonly capabilityOrder?: ServerOptions["capabilityOrder"];
  /** How the deployment sells calls with its own accounts; it sells none unless a test says so. */
  readonly procurement?: ServerOptions["procurement"];
  /**
   * What an app that hosts the server adds to it, such as routes of its own. A password server
   * serves every administration path unless this is given.
   */
  readonly extend?: (server: Server) => void;
}

/** Every path the admin plugin has, served as an app could serve them all. */
function serveAdministration(server: Server): void {
  const { administer } = server;
  if (administer === undefined)
    throw new Error("The server has no administrators");
  server.app.all("/api/auth/admin/*", (context) => administer(context));
}

// Shared by every harness, which may share one database and so its rate limits.
let addresses = 0;

export class Harness {
  readonly sent: MailMessage[] = [];
  /** Where results are kept, which outlives each request. */
  readonly results = memoryResults();

  readonly #options: HarnessOptions;

  constructor(
    readonly databaseURL: string,
    options: HarnessOptions = {},
  ) {
    this.#options = options;
  }

  /** Mail is the one thing replaced: whatever sends it is outside the server. */
  readonly #mail: MailSender = {
    send: async (message) => {
      if (this.#options.mail) return this.#options.mail.send(message);
      this.sent.push(message);
    },
  };

  get #auth(): AuthSettings {
    if (!this.#options.password) return settings;
    const { github: _github, google: _google, ...own } = settings;
    return { ...own, passwordSignIn: true, administration: true };
  }

  #administrator: Promise<Person> | undefined;

  /** The administrator the deployment was set up with, signed in. */
  administrator(): Promise<Person> {
    this.#administrator ??= (async () => {
      const email = `admin-${crypto.randomUUID().slice(0, 8)}@example.test`;
      const password = "the-administrators-password";
      const connection = await connect(this.databaseURL);
      try {
        await ensureAdministrator(
          connection.db,
          authFactory(this.#auth, undefined),
          { email, password },
        );
      } finally {
        await connection.close();
      }
      return this.#signedIn(email, password);
    })();
    return this.#administrator;
  }

  /** Someone whose account an administrator made, signed in. */
  async passwordPerson(password = "a-long-enough-password"): Promise<Person> {
    const email = `person-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const made = await this.post(
      "/api/auth/admin/create-user",
      { email, password, name: email },
      { cookie: (await this.administrator()).cookie },
    );
    if (made.status !== 200)
      throw new Error(`Making an account returned ${made.status}`);
    return this.#signedIn(email, password);
  }

  async #signedIn(email: string, password: string): Promise<Person> {
    const response = await this.signInWithPassword(email, password);
    if (response.status !== 200)
      throw new Error(`Sign in returned ${response.status}`);
    const { user } = (await response.clone().json()) as {
      user: { id: string };
    };
    return { email, cookie: cookieOf(response), id: user.id };
  }

  async signInWithPassword(
    email: string,
    password: string,
    options: Options = {},
  ): Promise<Response> {
    return this.post("/api/auth/sign-in/email", { email, password }, options);
  }

  address(): string {
    addresses++;
    return `10.0.${addresses >> 8}.${addresses & 255}`;
  }

  async get(path: string, options: Options = {}): Promise<Response> {
    return this.#serve(path, "GET", undefined, options);
  }

  async post(
    path: string,
    body: unknown,
    options: Options = {},
  ): Promise<Response> {
    return this.#serve(path, "POST", body, options);
  }

  async patch(
    path: string,
    body: unknown,
    options: Options = {},
  ): Promise<Response> {
    return this.#serve(path, "PATCH", body, options);
  }

  async put(
    path: string,
    body: unknown,
    options: Options = {},
  ): Promise<Response> {
    return this.#serve(path, "PUT", body, options);
  }

  async delete(path: string, options: Options = {}): Promise<Response> {
    return this.#serve(path, "DELETE", undefined, options);
  }

  /** A request of any method, for a client that is not the console's. */
  async request(
    method: string,
    path: string,
    body: unknown,
    options: Options = {},
  ): Promise<Response> {
    return this.#serve(path, method, body, options);
  }

  async requestCode(email: string, options: Options = {}): Promise<Response> {
    return this.post(
      "/api/auth/email-otp/send-verification-otp",
      { email, type: "sign-in" },
      options,
    );
  }

  latestCode(email: string): string {
    const message = this.sent.findLast((sent) => sent.to === email);
    const code = message?.text.match(/code is (\d+)/)?.[1];
    if (!code) throw new Error(`No code was sent to ${email}`);
    return code;
  }

  async signInWithCode(
    email: string,
    code: string,
    options: Options = {},
  ): Promise<Response> {
    return this.post(
      "/api/auth/sign-in/email-otp",
      { email, otp: code },
      options,
    );
  }

  /** The cookie header a browser would send back. */
  async signIn(email: string): Promise<string> {
    await this.requestCode(email);
    const response = await this.signInWithCode(email, this.latestCode(email));
    if (response.status !== 200)
      throw new Error(`Sign in returned ${response.status}`);
    return cookieOf(response);
  }

  /** Someone new, signed in. */
  async person(): Promise<Person> {
    const email = `person-${crypto.randomUUID().slice(0, 8)}@example.test`;
    await this.requestCode(email);
    const response = await this.signInWithCode(email, this.latestCode(email));
    if (response.status !== 200)
      throw new Error(`Sign in returned ${response.status}`);
    const { user } = (await response.clone().json()) as {
      user: { id: string };
    };
    return { email, cookie: cookieOf(response), id: user.id };
  }

  async rows(sql: string): Promise<Record<string, unknown>[]> {
    const client = new Client({ connectionString: this.databaseURL });
    await client.connect();
    try {
      return (await client.query(sql)).rows;
    } finally {
      await client.end();
    }
  }

  /**
   * A request someone else made, such as a client that has its own idea of how to send one. It is
   * given an address, as the app that hosts the server would, when it has none.
   */
  async handle(request: Request): Promise<Response> {
    const headers = new Headers(request.headers);
    if (!headers.has(ADDRESS_HEADER))
      headers.set(ADDRESS_HEADER, this.address());
    return this.#answer(new Request(request, { headers }));
  }

  async #serve(
    path: string,
    method: string,
    body: unknown,
    options: Options,
  ): Promise<Response> {
    const payload =
      options.raw !== undefined
        ? options.raw
        : body === undefined
          ? undefined
          : JSON.stringify(body);
    const request = new Request(settings.baseURL + path, {
      method,
      headers: {
        [ADDRESS_HEADER]: options.address ?? this.address(),
        ...(options.origin === null
          ? {}
          : { origin: options.origin ?? settings.appOrigin }),
        ...(payload === undefined
          ? {}
          : { "content-type": options.contentType ?? "application/json" }),
        ...(options.cookie ? { cookie: options.cookie } : {}),
        ...(options.authorization
          ? { authorization: options.authorization }
          : {}),
        ...options.headers,
      },
      ...(payload === undefined ? {} : { body: payload }),
    });
    return this.#answer(request);
  }

  async #server(closers: (() => Promise<void>)[]): Promise<Server> {
    return createServer({
      auth: this.#auth,
      clientAddress: (context) =>
        context.req.header(ADDRESS_HEADER) ?? this.address(),
      database: async () => {
        const database = await connect(this.databaseURL);
        closers.push(database.close);
        return database.db;
      },
      ...(this.#options.password ? {} : { mail: this.#mail }),
      ...(this.#options.authPlugins === undefined
        ? {}
        : { authPlugins: this.#options.authPlugins }),
      ...(this.#options.clientMetadataFetch === undefined
        ? {}
        : { clientMetadataFetch: this.#options.clientMetadataFetch }),
      ...(this.#options.mcpToolCallsPerMinute === undefined
        ? {}
        : { mcpToolCallsPerMinute: this.#options.mcpToolCallsPerMinute }),
      results: this.results,
      cursorKey: await cursorKey(
        Uint8Array.from(atob(CURSOR_SECRET), (char) => char.charCodeAt(0)),
      ),
      keyWrapper: await localKeyWrapper(CREDENTIAL_KEYS),
      destinations: PUBLIC_DESTINATIONS,
      fetch: this.#options.fetch ?? noSupplier,
      probe: this.#options.probe ?? { reachable: async () => true },
      ...(this.#options.now === undefined ? {} : { now: this.#options.now }),
      catalog: this.#options.catalog ?? DEFAULT_CATALOG,
      ...(this.#options.capabilityOrder === undefined
        ? {}
        : { capabilityOrder: this.#options.capabilityOrder }),
      ...(this.#options.oauthApps === undefined
        ? {}
        : { oauthApps: this.#options.oauthApps }),
      ...(this.#options.procurement === undefined
        ? {}
        : { procurement: this.#options.procurement }),
      ...(this.#options.observeNativeSchema === undefined
        ? {}
        : { observeNativeSchema: this.#options.observeNativeSchema }),
      report,
    });
  }

  async #answer(request: Request): Promise<Response> {
    const closers: (() => Promise<void>)[] = [];
    try {
      const server = await this.#server(closers);
      const extend =
        this.#options.extend ??
        (this.#options.password ? serveAdministration : undefined);
      extend?.(server);
      return await server.app.fetch(request);
    } finally {
      for (const close of closers) await close();
    }
  }
}

/** The providers and capabilities that ship, loaded only when a test asks for them. */
export async function shippedCatalog(): Promise<CatalogContents> {
  const { catalogCapabilities, catalogProviders } = await import(
    "../../src/providers/catalog"
  );
  return { providers: catalogProviders, capabilities: catalogCapabilities };
}

/** The credential service as the server wires it, over a database and with a given supplier. */
export async function vault(
  db: Database,
  fetch: (request: Request) => Promise<Response> = noSupplier,
) {
  return createVault({
    store: secretStorage(db),
    keyWrapper: await localKeyWrapper(CREDENTIAL_KEYS),
    providers: providerDirectory(
      DEFAULT_CATALOG.providers,
      customProviderStorage(db),
    ),
    destinations: PUBLIC_DESTINATIONS,
    fetch,
  });
}

export function cookieOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(";", 1)[0])
    .join("; ");
}

/** One migrated database for the test file that calls this at its top level. */
export function useHarness(extend?: (server: Server) => void): () => Harness {
  let database: TestDatabase | undefined;
  let harness: Harness | undefined;
  beforeAll(async () => {
    database = await createTestDatabase();
    harness = new Harness(database.url, extend === undefined ? {} : { extend });
  });
  afterAll(async () => {
    await database?.drop();
  });
  return () => {
    if (!harness) throw new Error("The test database is not ready");
    return harness;
  };
}
