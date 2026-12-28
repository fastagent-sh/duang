import type { Context, MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";
import {
  type ApiCode,
  type ApiStatus,
  apiError,
  type ErrorTranslation,
} from "../lib/api-error";
import type { Authenticator } from "./authenticator";
import { TeamError, type TeamErrorCode } from "./error";
import type { KeyPrincipal } from "./principal";
import type { SignedInTeams, TeamManager, TeamMembership, Teams } from "./team";

/** Who is calling, as the checks below have established it, for the routes after them. */
export type CallerEnvironment = {
  Variables: {
    user: SignedInTeams;
    key: KeyPrincipal;
    member: TeamMembership;
    manager: TeamManager;
  };
};

/** What the checks need of one request. */
export interface CallerServices {
  readonly authenticator: Authenticator;
  readonly teams: Teams;
}

/** The checks a route puts in front of itself, in the order they are listed here. */
export interface CallerChecks {
  /** A browser request that changes something must come from a trusted origin. */
  readonly requireOrigin: MiddlewareHandler<CallerEnvironment>;
  readonly requireUser: MiddlewareHandler<CallerEnvironment>;
  readonly requireKey: MiddlewareHandler<CallerEnvironment>;
  /** After `requireUser`: the user is a member of the route's team. */
  readonly requireMember: MiddlewareHandler<CallerEnvironment>;
  /** After `requireMember`: the member may manage the team. */
  readonly requireManager: MiddlewareHandler<CallerEnvironment>;
}

export function callerChecks(options: {
  readonly trustedOrigins: readonly string[];
  readonly services: (context: Context) => Promise<CallerServices>;
}): CallerChecks {
  const { trustedOrigins, services } = options;
  return {
    requireOrigin: createMiddleware<CallerEnvironment>(
      async (context, next) => {
        if (!trustedOrigins.includes(context.req.header("origin") ?? ""))
          throw apiError(403, "invalid_origin");
        await next();
      },
    ),

    // A request is authenticated here, from what it carries, so that the services below it are
    // given who the caller is and never a request to read it from.
    requireUser: createMiddleware<CallerEnvironment>(async (context, next) => {
      const cookie = context.req.header("cookie");
      const { authenticator, teams } = await services(context);
      const signedIn = cookie ? await authenticator.session(cookie) : undefined;
      if (signedIn === undefined) throw apiError(401, "unauthenticated");
      context.set("user", teams.signedIn(signedIn));
      await next();
    }),

    requireKey: createMiddleware<CallerEnvironment>(async (context, next) => {
      const key = /^Bearer (\S+)$/i.exec(
        context.req.header("authorization") ?? "",
      )?.[1];
      const principal = key
        ? await (await services(context)).authenticator.agent(key)
        : undefined;
      if (principal === undefined) throw apiError(401, "unauthenticated");
      context.set("key", principal);
      await next();
    }),

    requireMember: createMiddleware<CallerEnvironment>(
      async (context, next) => {
        const teamId = context.req.param("teamId");
        if (teamId === undefined) throw new Error("Route has no teamId");
        context.set(
          "member",
          await answered(() => context.get("user").member(teamId)),
        );
        await next();
      },
    ),

    requireManager: createMiddleware<CallerEnvironment>(
      async (context, next) => {
        context.set(
          "manager",
          await answered(async () => context.get("member").manager()),
        );
        await next();
      },
    ),
  };
}

// The checks are in front of every module's routes, so they answer their own refusals instead of
// leaving them to whichever module the route belongs to.
async function answered<T>(check: () => Promise<T>): Promise<T> {
  try {
    return await check();
  } catch (error) {
    const translated = error instanceof Error ? teamErrors(error) : undefined;
    throw translated ?? error;
  }
}

const STATUS: Readonly<
  Record<
    Exclude<TeamErrorCode, "invalid_email" | "invalid_input">,
    readonly [ApiStatus, ApiCode]
  >
> = {
  forbidden: [403, "forbidden"],
  not_recipient: [403, "not_recipient"],
  email_not_verified: [403, "email_not_verified"],
  not_found: [404, "not_found"],
  last_owner: [409, "last_owner"],
  already_member: [409, "already_member"],
  already_invited: [409, "already_invited"],
  limit_reached: [409, "limit_reached"],
};

export const teamErrors: ErrorTranslation = (error) => {
  if (!(error instanceof TeamError)) return undefined;
  if (error.code === "invalid_email")
    return apiError(400, "invalid_request", "email");
  if (error.code === "invalid_input")
    return apiError(400, "invalid_request", error.field);
  const [status, code] = STATUS[error.code];
  return apiError(status, code);
};
