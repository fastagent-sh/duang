import type { Database } from "../lib/database";
import { translating } from "./acting-as-member";
import type { Auth, AuthOptions } from "./auth";
import { betterAuthAuthenticator } from "./authentication";
import type { Authenticator } from "./authenticator";
import type { DeviceKeys } from "./devices/device";
import { deviceKeyStorage } from "./devices/storage";
import { grantStorage, teamGrantStorage } from "./grants/storage";
import { betterAuthKeys } from "./keys/storage";
import { betterAuthTeams } from "./storage";
import { createTeams, type Teams } from "./team";

/** Teams, team keys and who is calling, over one Better Auth instance on `database`. */
export function teamServices(
  database: Database,
  authOn: (db: Database, options?: AuthOptions) => Auth,
  /** The name of the MCP server, which the access tokens of its clients are for. */
  resource: string,
  mailEnabled: boolean,
): {
  readonly teams: Teams;
  readonly authenticator: Authenticator;
  readonly devices: DeviceKeys;
  readonly auth: (request: Request) => Promise<Response>;
  /**
   * Answers an administrator's request in one transaction, so that a refused removal leaves the
   * account whole: Better Auth deletes its sessions and sign-in methods before the person, and
   * only the person's deletion is refused when they are a team's only owner.
   */
  readonly administer: (request: Request) => Promise<Response>;
} {
  const auth = authOn(database);
  const devices = deviceKeyStorage(database);
  return {
    devices,
    teams: createTeams(
      betterAuthTeams(database, auth, authOn, mailEnabled),
      betterAuthKeys(database, auth, authOn),
      teamGrantStorage(database),
    ),
    authenticator: betterAuthAuthenticator(
      auth,
      grantStorage(database, resource),
      devices,
    ),
    auth: (request: Request) => auth.handler(request),
    administer: (request: Request) =>
      translating(() =>
        database.transaction((tx) => authOn(tx).handler(request)),
      ),
  };
}
