import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  sessionMiddleware,
} from "better-auth/api";
import {
  type DeviceAuthorizationGrant,
  deviceAuthorization,
  redeemDeviceCode,
} from "better-auth/plugins";
import { and, eq, gt, sql } from "drizzle-orm";
import * as z from "zod";
import type { Database } from "../../lib/database";
import { deviceCode, member } from "../schema";
import type { DeviceKeyApproval, IssuedDeviceKey } from "./device";
import { deviceLabel } from "./label";

/** The one client that asks for a device key: duang's own command line. */
export const DEVICE_CLIENT = "duang-cli";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
// How long a person has to answer. Long enough to find the page on another machine, short enough
// that a code seen over a shoulder is of no use for long.
const REQUEST_LIFETIME = "15m";
const POLLING_INTERVAL = "5s";

export interface DeviceAuthorizationSettings {
  /** Where the console runs, and so where a person answers. */
  readonly appOrigin: string;
}

/** What a device was given: Better Auth does not know what a key is, and the core does. */
export type IssueDeviceKey = (
  approval: DeviceKeyApproval,
) => Promise<IssuedDeviceKey>;

function refused(
  status: "BAD_REQUEST" | "FORBIDDEN" | "UNAUTHORIZED",
  error: string,
  description: string,
): APIError {
  return new APIError(status, { error, error_description: description });
}

/** What a person types or is sent, which may carry the dash or the case a page showed it with. */
function userCodeOf(typed: string): string {
  return typed.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

/**
 * Better Auth's device authorization, in which a command line asks, a person answers on the
 * console, and the command line is given a key. What Better Auth gives is the request and its
 * polling: the codes, their expiry, how often a device may ask again and that a code is used once.
 * What it does not give is the team, which is chosen and approved by the person every time, and
 * what the device is given, which is a team key and not a session.
 */
export function deviceAuthorizationPlugins(
  settings: DeviceAuthorizationSettings,
  database: Database,
  issue: IssueDeviceKey,
): BetterAuthPlugin[] {
  const grant: DeviceAuthorizationGrant<{
    device_label: z.ZodOptional<z.ZodString>;
  }> = {
    requestSchemaFields: { device_label: z.string().max(512).optional() },
    deviceCodeSchemaFields: {
      teamId: { type: "string", required: false },
      deviceLabel: { type: "string", required: false },
    },
    authorizeRequest({ request }) {
      if (
        request.client_id !== undefined &&
        request.client_id !== DEVICE_CLIENT
      )
        throw refused("BAD_REQUEST", "invalid_client", "Unknown client");
      // A request is bound to whoever opens its page first, never to someone it names, and
      // asks for no scope: what a device key may do is not up to the device.
      if (request.user_id !== undefined)
        throw refused(
          "BAD_REQUEST",
          "invalid_request",
          "user_id is not accepted",
        );
      if (request.scope !== undefined)
        throw refused("BAD_REQUEST", "invalid_scope", "scope is not accepted");
      return {
        clientId: DEVICE_CLIENT,
        deviceCodeFields: {
          deviceLabel: deviceLabel(request.device_label),
        },
      };
    },
    // A device is never given a session: this grant's only redemption is `/device/key`.
    assertSessionRedemption() {
      throw refused(
        "BAD_REQUEST",
        "invalid_grant",
        "A device is given a key, not a session",
      );
    },
    getVerificationContext(code) {
      return {
        device_label:
          typeof code.deviceLabel === "string" ? code.deviceLabel : "",
      };
    },
  };
  return [
    deviceAuthorization({
      expiresIn: REQUEST_LIFETIME,
      interval: POLLING_INTERVAL,
      verificationUri: new URL("/device", settings.appOrigin).href,
      grant,
    }),
    {
      id: "duang-device",
      endpoints: {
        // The person's approval, which names the team. It is the console's only way to approve
        // a device, and Better Auth's own approval, which names none, is not served.
        approveDevice: createAuthEndpoint(
          "/device/authorize",
          {
            method: "POST",
            use: [sessionMiddleware],
            requireHeaders: true,
            body: z.object({
              user_code: z.string().min(1).max(64),
              team_id: z.string().min(1).max(64),
            }),
          },
          async (context) => {
            const { user } = context.context.session;
            const { user_code: typed, team_id: team } = context.body;
            const [found] = await database
              .select()
              .from(deviceCode)
              .where(eq(deviceCode.userCode, userCodeOf(typed)));
            if (!found)
              throw refused("BAD_REQUEST", "invalid_request", "Unknown code");
            if (found.expiresAt <= new Date())
              throw refused(
                "BAD_REQUEST",
                "expired_token",
                "The code has expired",
              );
            // Whoever opened the page first answers it, and no one else.
            if (found.userId !== user.id)
              throw refused(
                "FORBIDDEN",
                "access_denied",
                "This request is not yours to answer",
              );
            if (found.status !== "pending")
              throw refused(
                "BAD_REQUEST",
                "invalid_request",
                "The request was answered",
              );
            // One statement, so that the answer is only given while the request is still open
            // and the person is still in the team they name.
            const approved = await database
              .update(deviceCode)
              .set({ status: "approved", teamId: team })
              .where(
                and(
                  eq(deviceCode.id, found.id),
                  eq(deviceCode.status, "pending"),
                  eq(deviceCode.userId, user.id),
                  gt(deviceCode.expiresAt, sql`now()`),
                  sql`exists (select 1 from ${member} where ${member.organizationId} = ${team} and ${member.userId} = ${user.id})`,
                ),
              )
              .returning({ id: deviceCode.id });
            if (approved.length === 0)
              throw refused(
                "FORBIDDEN",
                "access_denied",
                "Choose one of your teams",
              );
            return context.json({ success: true });
          },
        ),
        // What the device does with the approval: trades its code for the key. Only the one
        // redemption that consumes the code makes a key.
        redeemDevice: createAuthEndpoint(
          "/device/key",
          {
            method: "POST",
            body: z.object({
              grant_type: z.literal(DEVICE_GRANT),
              device_code: z.string().min(1).max(256),
              client_id: z.string().min(1).max(64),
            }),
            metadata: { noStore: true },
          },
          async (context) => {
            const { device_code: code, client_id: client } = context.body;
            const { claimedDeviceCode, user } = await redeemDeviceCode<
              { teamId?: string | null; deviceLabel?: string | null },
              undefined,
              undefined
            >({
              ctx: context,
              deviceCode: code,
              authorizeRedemption(record) {
                if (record.clientId !== client)
                  throw refused(
                    "BAD_REQUEST",
                    "invalid_grant",
                    "Client mismatch",
                  );
                return {
                  ownershipWhere: { field: "clientId", value: client },
                  context: undefined,
                };
              },
              prepareRedemption: () => undefined,
            });
            const teamId = claimedDeviceCode.teamId;
            // Approved means a team was named; the database says as much.
            if (typeof teamId !== "string")
              throw new APIError("INTERNAL_SERVER_ERROR", {
                error: "server_error",
                error_description: "The approval names no team",
              });
            if ((user as { banned?: boolean | null }).banned === true)
              throw refused(
                "BAD_REQUEST",
                "access_denied",
                "The person may not sign in",
              );
            let issued: IssuedDeviceKey;
            try {
              issued = await issue({
                userId: user.id,
                teamId,
                label: deviceLabel(claimedDeviceCode.deviceLabel),
              });
            } catch (error) {
              // Not in the team any more: the approval was withdrawn after it was given, and the
              // device is told so as it is when the approval is denied.
              if (leftTheTeam(error))
                throw refused(
                  "BAD_REQUEST",
                  "access_denied",
                  "The approval was withdrawn",
                );
              throw error;
            }
            context.setHeader("Cache-Control", "no-store");
            context.setHeader("Pragma", "no-cache");
            return context.json({
              access_token: issued.secret,
              token_type: "Bearer",
              key_id: issued.keyId,
              team_id: teamId,
              team_name: issued.teamName,
            });
          },
        ),
      },
    },
  ];
}

/** Whether making the key failed because the person is not in the team, as it may when they leave in between. */
function leftTheTeam(error: unknown): boolean {
  if (error instanceof APIError) return true;
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause)
    if (
      "constraint" in cause &&
      cause.constraint === "device_key_requires_member"
    )
      return true;
  return false;
}
