import { type Context, Hono } from "hono";
import { apiError } from "../../lib/api-error";
import type { CallerChecks, CallerEnvironment } from "../caller-api";
import type { DeviceKeys } from "./device";

/**
 * What a device does with the key it was given, which a person's session is not there to do: end
 * it. The command line signs out by revoking the key it holds, and no other key can be revoked
 * this way, since a team key is the team's and a person revokes it.
 */
export function deviceKeyRoutes(
  { requireKey }: CallerChecks,
  devices: (context: Context) => Promise<DeviceKeys>,
): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();
  app.delete("/v1/device-key", requireKey, async (context) => {
    const revoked = await (await devices(context)).revoke(
      context.get("key").keyId,
    );
    if (!revoked) throw apiError(403, "forbidden");
    return context.body(null, 204);
  });
  return app;
}
