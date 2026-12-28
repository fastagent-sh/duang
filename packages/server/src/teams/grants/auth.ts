import {
  type ClientDiscovery,
  oauthProvider,
} from "@better-auth/oauth-provider";
import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
  sessionMiddleware,
} from "better-auth/api";
import { and, eq } from "drizzle-orm";
import type { Database } from "../../lib/database";
import { member } from "../schema";
import { ACCESS_TOKEN_PREFIX, hashToken, REFRESH_TOKEN_PREFIX } from "./token";

/**
 * What an MCP client may ask for, and all of it: `mcp` is the use of the tools, and
 * `offline_access` is what a refresh token needs. Neither narrows what the client can do, which
 * is everything a team key can: that is one team, and nothing else.
 */
export const MCP_SCOPES = ["mcp", "offline_access"] as const;

/** The name a client asks for the MCP server by, and a token it is given is for. */
export function mcpResource(baseURL: string): string {
  return new URL("/mcp", baseURL).href;
}

export interface McpAuthorizationSettings {
  readonly baseURL: string;
  /** Where the console runs, and so where a person signs in and approves. */
  readonly appOrigin: string;
}

/**
 * Better Auth as an authorization server for MCP clients: a client registers itself, the person
 * signs in and chooses a team, and approves it for that team alone.
 *
 * Tokens are opaque and kept, not signed: what a request carries is looked up on every request, so
 * that a token that has been revoked, or whose person has left the team, stops working at once and
 * not when it would have expired.
 */
export function mcpAuthorization(
  settings: McpAuthorizationSettings,
  database: Database,
  clientDiscovery?: ClientDiscovery,
): BetterAuthPlugin[] {
  const resource = mcpResource(settings.baseURL);
  const page = (path: string) => new URL(path, settings.appOrigin).href;

  async function teamOf(
    userId: string,
    chosen: unknown,
  ): Promise<string | undefined> {
    if (typeof chosen !== "string" || chosen === "") return undefined;
    const [found] = await database
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.userId, userId), eq(member.organizationId, chosen)))
      .limit(1);
    return found === undefined ? undefined : chosen;
  }

  return [
    oauthProvider({
      loginPage: page("/sign-in"),
      consentPage: page("/oauth/consent"),
      scopes: [...MCP_SCOPES],
      // Only a person approving a client for a team is served: no client acts for no one.
      grantTypes: ["authorization_code", "refresh_token"],
      disableJwtPlugin: true,
      // Kept as grants/storage.ts finds them.
      storeTokens: { hash: hashToken },
      prefix: {
        opaqueAccessToken: ACCESS_TOKEN_PREFIX,
        refreshToken: REFRESH_TOKEN_PREFIX,
      },
      // A client that names itself by the URL of a document that describes it is found from that
      // document, which is what MCP asks a client to do first.
      ...(clientDiscovery === undefined
        ? {}
        : { extensions: [{ clientDiscovery }] }),
      // Clients arrive without anyone to ask: MCP clients that have no such document register
      // themselves. What they are given is the one resource and the scopes above, and what they
      // may do is up to a person.
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      clientRegistrationDefaultScopes: [...MCP_SCOPES],
      clientRegistrationDefaultResources: [resource],
      // Most MCP clients are programs on the person's machine, whose address is a loopback one.
      clientRegistrationDefaultApplicationType: "infer",
      resources: [resource],
      // Between signing in and approving, the person chooses the team, which is never inferred:
      // not from the team they last had open, and not from anything the client sent.
      postLogin: {
        page: page("/oauth/team"),
        async shouldRedirect({ user, session, isContinuation }) {
          if (!isContinuation) return true;
          return (
            (await teamOf(user.id, session.activeOrganizationId)) === undefined
          );
        },
        async consentReferenceId({ user, session }) {
          const team = await teamOf(user.id, session.activeOrganizationId);
          if (team === undefined)
            throw new APIError("BAD_REQUEST", {
              error: "invalid_request",
              error_description: "Choose one of your teams",
            });
          return team;
        },
      },
    }),
    {
      id: "mcp-team",
      endpoints: {
        // The person's choice of a team, which is the console's only way to make one: it is made
        // from the person's own teams, and Better Auth's endpoints for teams are not served.
        chooseTeam: createAuthEndpoint(
          "/oauth2/choose-team",
          {
            method: "POST",
            use: [sessionMiddleware],
            requireHeaders: true,
          },
          async (context) => {
            const { session, user } = context.context.session;
            const chosen: unknown = (context.body as { team_id?: unknown })
              ?.team_id;
            const team = await teamOf(user.id, chosen);
            if (team === undefined)
              throw new APIError("FORBIDDEN", {
                error: "access_denied",
                error_description: "Choose one of your teams",
              });
            await context.context.internalAdapter.updateSession(session.token, {
              activeOrganizationId: team,
            });
            return context.json({ team_id: team });
          },
        ),
      },
      // What the person approves is the team the page showed them, not whichever the browser has
      // chosen by the time the approval arrives: a second tab may have chosen another.
      hooks: {
        before: [
          {
            matcher: (context) => context.path === "/oauth2/consent",
            handler: createAuthMiddleware(async (context) => {
              const session = await getSessionFromCtx(context);
              // Nobody signed in is refused by the endpoint, which says so as it always does.
              if (session === null) return;
              const shown: unknown = context.body?.team_id;
              if (
                typeof shown !== "string" ||
                shown !== session.session.activeOrganizationId
              )
                throw new APIError("BAD_REQUEST", {
                  error: "invalid_request",
                  error_description: "The team approved is not the one chosen",
                });
            }),
          },
        ],
      },
    },
  ];
}
