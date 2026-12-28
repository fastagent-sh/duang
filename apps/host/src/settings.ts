import { BlockList, isIP } from "node:net";
import {
  type AuthSettings,
  type OAuthApp,
  type OAuthApps,
  oauthApp,
} from "@duang-ai/server";

/** Its message names a variable, never a value, so it is safe to print. */
export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

export interface HostSettings {
  readonly auth: AuthSettings;
  readonly databaseURL: string;
  readonly port: number;
  /** Where results are kept, under `results/`. */
  readonly dataDir: string;
  /** `id:base64` entries, read by the key wrapper; it reports what is wrong without a value. */
  readonly credentialKeys: string;
  /** What cursors for the next page are signed with. */
  readonly cursorSecret: Uint8Array<ArrayBuffer>;
  /** The proxies whose `X-Forwarded-For` is believed; none unless set. */
  readonly trustedProxies: BlockList;
  /** Optional internal origin of the web SSR process to proxy non-API page requests to. */
  readonly webOrigin?: string;
  /** The apps registered with providers' authorization servers, by the name definitions give them. */
  readonly oauthApps: OAuthApps;
  /** The administrator the deployment is set up with, if any. */
  readonly administrator?: {
    readonly email: string;
    readonly password: string;
  };
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
// Better Auth's own minimum, which making the account would otherwise refuse after startup.
const MIN_PASSWORD_LENGTH = 8;

export function hostSettings(
  env: Readonly<Record<string, string | undefined>>,
): HostSettings {
  const required = (name: string): string => {
    const value = optional(env, name);
    if (value === undefined)
      throw new ConfigurationError(`Missing configuration: ${name}`);
    return value;
  };
  const betterAuthSecret = required("BETTER_AUTH_SECRET");
  if (betterAuthSecret.length < 32)
    throw new ConfigurationError(
      "BETTER_AUTH_SECRET must contain at least 32 characters",
    );
  const github = pairOf(env, "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET");
  const google = pairOf(env, "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET");
  const administrator = pairOf(env, "ADMIN_EMAIL", "ADMIN_PASSWORD");
  if (administrator && administrator[1].length < MIN_PASSWORD_LENGTH)
    throw new ConfigurationError(
      `ADMIN_PASSWORD must contain at least ${MIN_PASSWORD_LENGTH} characters`,
    );
  const baseURL = origin("BETTER_AUTH_URL", required("BETTER_AUTH_URL"));
  const appOrigin = optional(env, "APP_ORIGIN");
  const webOrigin = optional(env, "WEB_ORIGIN");
  return {
    auth: {
      baseURL,
      // The console is served from the same origin as the server unless it is said otherwise.
      appOrigin:
        appOrigin === undefined ? baseURL : origin("APP_ORIGIN", appOrigin),
      betterAuthSecret,
      // There is no mail: people sign in with a password, or with an OAuth app.
      passwordSignIn: true,
      administration: true,
      ...(github && {
        github: { clientId: github[0], clientSecret: github[1] },
      }),
      ...(google && {
        google: { clientId: google[0], clientSecret: google[1] },
      }),
    },
    databaseURL: required("DATABASE_URL"),
    port: portOf(optional(env, "PORT") ?? "3000"),
    dataDir: optional(env, "DATA_DIR") ?? "./data",
    credentialKeys: required("CREDENTIAL_KEYS"),
    cursorSecret: cursorSecretOf(required("CURSOR_KEY")),
    trustedProxies: proxiesOf(optional(env, "TRUSTED_PROXIES") ?? ""),
    ...(webOrigin !== undefined && {
      webOrigin: internalOrigin("WEB_ORIGIN", webOrigin),
    }),
    oauthApps: oauthAppsOf(env),
    ...(administrator && {
      administrator: { email: administrator[0], password: administrator[1] },
    }),
  };
}

function optional(
  env: Readonly<Record<string, string | undefined>>,
  name: string,
): string | undefined {
  const value = env[name];
  return value === undefined || value.trim() === "" ? undefined : value;
}

/** Two settings that only mean something together: both, or neither. */
function pairOf(
  env: Readonly<Record<string, string | undefined>>,
  first: string,
  second: string,
): readonly [string, string] | undefined {
  const a = optional(env, first);
  const b = optional(env, second);
  if (a === undefined && b === undefined) return undefined;
  if (a === undefined || b === undefined)
    throw new ConfigurationError(`${first} and ${second} go together`);
  return [a, b];
}

// `OAUTH_<APP>_CLIENT_ID` and `OAUTH_<APP>_CLIENT_SECRET`, where `<APP>` is the name a provider's
// definition gives its app, in capitals and with `_` for `-`: `OAUTH_GOOGLE_CLIENT_ID` is `google`.
// What else the deployment holds for the app is `OAUTH_<APP>_FIELD_<NAME>`, `<NAME>` being what the
// definition's `appFields` call it in capitals: `OAUTH_GOOGLE_FIELD_DEVELOPER_TOKEN` is
// `developer_token`.
const OAUTH_SETTING = /^OAUTH_([A-Z][A-Z0-9_]*)_CLIENT_(?:ID|SECRET)$/;
const OAUTH_FIELD = /^OAUTH_([A-Z][A-Z0-9_]*?)_FIELD_([A-Z][A-Z0-9_]*)$/;
const appName = (setting: string): string =>
  setting.toLowerCase().replaceAll("_", "-");

function oauthAppsOf(
  env: Readonly<Record<string, string | undefined>>,
): OAuthApps {
  const apps: Record<string, OAuthApp> = {};
  for (const name of Object.keys(env)) {
    const app = OAUTH_SETTING.exec(name)?.[1];
    if (app === undefined) continue;
    const pair = pairOf(
      env,
      `OAUTH_${app}_CLIENT_ID`,
      `OAUTH_${app}_CLIENT_SECRET`,
    );
    if (pair === undefined) continue;
    const fields: Record<string, string> = {};
    for (const setting of Object.keys(env)) {
      const found = OAUTH_FIELD.exec(setting);
      const value = optional(env, setting);
      if (found?.[1] === app && value !== undefined)
        fields[(found[2] as string).toLowerCase()] = value;
    }
    apps[appName(app)] = oauthApp(pair[0], pair[1], fields);
  }
  // A field of an app that has no client id and secret would be set and never used.
  for (const setting of Object.keys(env)) {
    const found = OAUTH_FIELD.exec(setting);
    if (
      found?.[1] !== undefined &&
      optional(env, setting) !== undefined &&
      !Object.hasOwn(apps, appName(found[1]))
    )
      throw new ConfigurationError(
        `${setting} needs OAUTH_${found[1]}_CLIENT_ID and OAUTH_${found[1]}_CLIENT_SECRET`,
      );
  }
  return apps;
}

function portOf(value: string): number {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port > 65535)
    throw new ConfigurationError("PORT must be a port number");
  return port;
}

function cursorSecretOf(encoded: string): Uint8Array<ArrayBuffer> {
  const invalid = new ConfigurationError(
    "CURSOR_KEY must be base64 of at least 32 bytes",
  );
  let secret: Uint8Array<ArrayBuffer>;
  try {
    secret = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
  } catch {
    throw invalid;
  }
  if (secret.length < 32) throw invalid;
  return secret;
}

/** Addresses and networks, such as `10.0.0.5` or `172.16.0.0/12`, separated by commas. */
function proxiesOf(value: string): BlockList {
  const proxies = new BlockList();
  for (const entry of value.split(",").map((part) => part.trim())) {
    if (entry === "") continue;
    const [address = "", prefix, ...rest] = entry.split("/");
    const family = isIP(address);
    const bits = prefix === undefined ? undefined : Number(prefix);
    const most = family === 4 ? 32 : 128;
    if (
      family === 0 ||
      rest.length > 0 ||
      (prefix !== undefined &&
        (!/^\d+$/.test(prefix) || (bits as number) > most))
    )
      throw new ConfigurationError(
        "TRUSTED_PROXIES must be addresses or networks separated by commas",
      );
    const type = family === 4 ? "ipv4" : "ipv6";
    if (bits === undefined) proxies.addAddress(address, type);
    else proxies.addSubnet(address, bits, type);
  }
  return proxies;
}

/** HTTPS, or HTTP on loopback for local development; never a path, credentials or a query. */
function origin(name: string, value: string): string {
  const invalid = new ConfigurationError(
    `${name} must be an HTTPS origin, or an HTTP origin on loopback`,
  );
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid;
  }
  const secure =
    url.protocol === "https:" ||
    (url.protocol === "http:" && LOOPBACK.has(url.hostname));
  if (
    !secure ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw invalid;
  return url.origin;
}

/** HTTP or HTTPS internal origin (e.g. `http://web:3001` in Docker Compose); never a path, credentials or query. */
function internalOrigin(name: string, value: string): string {
  const invalid = new ConfigurationError(
    `${name} must be an HTTP or HTTPS origin`,
  );
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid;
  }
  const allowed = url.protocol === "https:" || url.protocol === "http:";
  if (
    !allowed ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw invalid;
  return url.origin;
}
