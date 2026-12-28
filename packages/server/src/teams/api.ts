import { type Context, Hono } from "hono";
import { answerErrors, apiError } from "../lib/api-error";
import {
  invalidBody,
  limitBody,
  requireJson,
  schemaValidator,
} from "../lib/api-validation";
import { invitationBody, roleBody, teamBody } from "./body";
import {
  type CallerChecks,
  type CallerEnvironment,
  teamErrors,
} from "./caller-api";
import type {
  Invitation,
  Team,
  TeamMember,
  Teams,
  UserInvitation,
} from "./team";

function teamView(team: Team) {
  return {
    id: team.id,
    name: team.name,
    role: team.role,
    created_at: team.createdAt.toISOString(),
  };
}

function invitationView(invitation: Invitation) {
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    status: invitation.status,
    inviter: invitation.inviter,
    expires_at: invitation.expiresAt.toISOString(),
    created_at: invitation.createdAt.toISOString(),
  };
}

function userInvitationView(invitation: UserInvitation) {
  return {
    id: invitation.id,
    team: invitation.team,
    role: invitation.role,
    inviter: invitation.inviter,
    expires_at: invitation.expiresAt.toISOString(),
    created_at: invitation.createdAt.toISOString(),
  };
}

function memberView(member: TeamMember) {
  return {
    id: member.id,
    role: member.role,
    created_at: member.createdAt.toISOString(),
    user: member.user,
  };
}

const team = "/v1/teams/:teamId{[A-Za-z0-9_-]{1,64}}";
const memberPath = `${team}/members/:memberId{[A-Za-z0-9_-]{1,64}}` as const;
const invitationPath =
  `${team}/invitations/:invitationId{[A-Za-z0-9_-]{1,64}}` as const;

export function teamRoutes(
  { requireOrigin, requireUser, requireMember, requireManager }: CallerChecks,
  preview: {
    readonly teams: (context: Context) => Promise<Teams>;
    readonly allowPreview: (context: Context) => Promise<boolean>;
  },
): Hono<CallerEnvironment> {
  const app = new Hono<CallerEnvironment>();
  app.onError(answerErrors(teamErrors));

  app.post(
    "/v1/teams",
    requireOrigin,
    requireUser,
    requireJson,
    limitBody,
    schemaValidator("json", teamBody, invalidBody, { excess: "ignore" }),
    async (context) => {
      const { name } = context.req.valid("json");
      return context.json(
        teamView(await context.get("user").create(name)),
        201,
      );
    },
  );

  app.get("/v1/teams", requireUser, async (context) => {
    return context.json({
      teams: (await context.get("user").list()).map(teamView),
    });
  });

  app.get(`${team}/members`, requireUser, requireMember, async (context) => {
    return context.json({
      members: (await context.get("member").members()).map(memberView),
    });
  });

  app.patch(
    memberPath,
    requireOrigin,
    requireUser,
    requireMember,
    requireManager,
    requireJson,
    limitBody,
    schemaValidator("json", roleBody, invalidBody, { excess: "ignore" }),
    async (context) => {
      const memberId = context.req.param("memberId");
      if (memberId === undefined) throw new Error("Route has no memberId");
      const { role } = context.req.valid("json");
      return context.json(
        memberView(await context.get("manager").changeRole(memberId, role)),
      );
    },
  );

  app.delete(
    memberPath,
    requireOrigin,
    requireUser,
    requireMember,
    requireManager,
    async (context) => {
      await context.get("manager").removeMember(context.req.param("memberId"));
      return context.body(null, 204);
    },
  );

  app.post(
    `${team}/invitations`,
    requireOrigin,
    requireUser,
    requireMember,
    requireManager,
    requireJson,
    limitBody,
    schemaValidator("json", invitationBody, invalidBody, { excess: "ignore" }),
    async (context) => {
      const { email, role, resend = false } = context.req.valid("json");
      const result = await context.get("manager").invite(email, role, resend);
      if (result.mailDelivery === "failed")
        return context.json(
          {
            error: "mail_delivery_failed",
            invitation: invitationView(result.invitation),
          },
          503,
        );
      return context.json(
        {
          ...invitationView(result.invitation),
          mail_delivery: result.mailDelivery,
        },
        resend ? 200 : 201,
      );
    },
  );

  app.get(
    `${team}/invitations`,
    requireUser,
    requireMember,
    requireManager,
    async (context) => {
      return context.json({
        invitations: (await context.get("manager").invitations()).map(
          invitationView,
        ),
      });
    },
  );

  app.delete(
    invitationPath,
    requireOrigin,
    requireUser,
    requireMember,
    requireManager,
    async (context) => {
      await context
        .get("manager")
        .cancelInvitation(context.req.param("invitationId"));
      return context.body(null, 204);
    },
  );

  app.get("/v1/invitations", requireUser, async (context) => {
    return context.json({
      invitations: (await context.get("user").invitations()).map(
        userInvitationView,
      ),
    });
  });

  app.get(
    "/v1/invitations/:invitationId{[A-Za-z0-9_-]{1,64}}/preview",
    async (context) => {
      if (!(await preview.allowPreview(context)))
        throw apiError(429, "too_many_requests");
      const found = await (await preview.teams(context)).previewInvitation(
        context.req.param("invitationId"),
      );
      return context.json({
        team: found.team,
        role: found.role,
        expires_at: found.expiresAt.toISOString(),
      });
    },
  );

  app.get(
    "/v1/invitations/:invitationId{[A-Za-z0-9_-]{1,64}}",
    requireUser,
    async (context) => {
      const offer = await context
        .get("user")
        .describeInvitation(context.req.param("invitationId"));
      return context.json({
        team: offer.team,
        role: offer.role,
        inviter: offer.inviter,
        expires_at: offer.expiresAt.toISOString(),
      });
    },
  );

  app.post(
    "/v1/invitations/:invitationId{[A-Za-z0-9_-]{1,64}}/accept",
    requireOrigin,
    requireUser,
    async (context) => {
      return context.json(
        teamView(
          await context
            .get("user")
            .acceptInvitation(context.req.param("invitationId")),
        ),
      );
    },
  );

  app.post(
    "/v1/invitations/:invitationId{[A-Za-z0-9_-]{1,64}}/reject",
    requireOrigin,
    requireUser,
    async (context) => {
      await context
        .get("user")
        .rejectInvitation(context.req.param("invitationId"));
      return context.body(null, 204);
    },
  );

  return app;
}
