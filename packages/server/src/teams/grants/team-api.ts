import { Hono } from "hono";
import { answerErrors } from "../../lib/api-error";
import {
  type CallerChecks,
  type CallerEnvironment,
  teamErrors,
} from "../caller-api";
import type { TeamGrant } from "./grant";

function grantView(grant: TeamGrant) {
  return {
    id: grant.id,
    client: grant.client,
    person: grant.person,
    approved_at: grant.approvedAt.toISOString(),
  };
}

const team = "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}";
const grantPath = `${team}/grants/:grantId{[A-Za-z0-9_-]{1,64}}` as const;

/**
 * The MCP clients the team's members have approved for it. Every member sees them, since an
 * agent that acts for the team is the team's to know about; withdrawing one is its person's, or
 * an owner's.
 */
export function teamGrantRoutes({
  requireOrigin,
  requireUser,
  requireMember,
}: CallerChecks): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();
  app.onError(answerErrors(teamErrors));

  app.get(`${team}/grants`, requireUser, requireMember, async (context) =>
    context.json({
      grants: (await context.get("member").grants.list()).map(grantView),
    }),
  );

  app.delete(
    grantPath,
    requireOrigin,
    requireUser,
    requireMember,
    async (context) => {
      await context.get("member").grants.revoke(context.req.param("grantId"));
      return context.body(null, 204);
    },
  );

  return app;
}
