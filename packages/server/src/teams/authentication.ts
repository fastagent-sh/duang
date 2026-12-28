import { type Auth, TEAM_KEYS } from "./auth";
import type { Authenticator } from "./authenticator";
import type { DeviceKeys } from "./devices/device";
import type { Grants } from "./grants/grant";
import { isAccessToken } from "./grants/token";
import { isTeamKey } from "./keys/format";

export function betterAuthAuthenticator(
  auth: Auth,
  grants: Grants,
  devices: DeviceKeys,
): Authenticator {
  const authenticator: Authenticator = {
    async session(cookie) {
      const result = await auth.api.getSession({
        headers: new Headers({ cookie }),
      });
      return result
        ? Object.freeze({
            kind: "user",
            userId: result.user.id,
            session: Object.freeze({ cookie }),
          })
        : undefined;
    },
    async teamKey(key) {
      if (!isTeamKey(key)) return undefined;
      const result = await auth.api.verifyApiKey({
        body: { key, configId: TEAM_KEYS },
      });
      if (!result.valid || !result.key || result.key.configId !== TEAM_KEYS)
        return undefined;
      // A device key is a person's, and stands while they are in the team and may sign in.
      if (!(await devices.stands(result.key.id))) return undefined;
      return {
        kind: "key",
        keyId: result.key.id,
        teamId: result.key.referenceId,
      };
    },
    async agent(token) {
      return isAccessToken(token)
        ? grants.authenticate(token)
        : authenticator.teamKey(token);
    },
  };
  return authenticator;
}
