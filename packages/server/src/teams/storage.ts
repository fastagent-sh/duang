import { APIError } from "better-auth/api";
import { and, eq, gt, sql } from "drizzle-orm";
import type { Database } from "../lib/database";
import { type AuthOn, sessionOf, translating } from "./acting-as-member";
import type { Auth } from "./auth";
import { TeamError } from "./error";
import { parseRole, type Role } from "./role";
import {
  invitation,
  member,
  organization,
  rateLimit,
  session,
  user,
} from "./schema";
import type {
  Invitation,
  InvitationInviter,
  MailDelivery,
  Team,
  TeamMember,
  TeamsPort,
  UserInvitation,
} from "./team";

function checkedRole(value: string | null): Role {
  const role = parseRole(value ?? "member");
  if (!role) throw new Error("Invalid stored team role");
  return role;
}

function toTeam(row: {
  id: string;
  name: string;
  role: string;
  createdAt: Date;
}): Team {
  return {
    id: row.id,
    name: row.name,
    role: checkedRole(row.role),
    createdAt: row.createdAt,
  };
}

function toInvitation(row: {
  id: string;
  email: string;
  role: string | null;
  status: string;
  inviter: InvitationInviter;
  expiresAt: Date;
  createdAt: Date;
}): Invitation {
  return {
    id: row.id,
    email: row.email,
    role: checkedRole(row.role),
    status: row.status,
    inviter: row.inviter,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
  };
}

const memberColumns = {
  id: member.id,
  role: member.role,
  createdAt: member.createdAt,
  userId: user.id,
  name: user.name,
  email: user.email,
  image: user.image,
};
function toMember(row: {
  id: string;
  role: string;
  createdAt: Date;
  userId: string;
  name: string;
  email: string;
  image: string | null;
}): TeamMember {
  return {
    id: row.id,
    role: checkedRole(row.role),
    createdAt: row.createdAt,
    user: {
      id: row.userId,
      name: row.name,
      email: row.email,
      image: row.image,
    },
  };
}

async function findMember(
  database: Database,
  teamId: string,
  memberId: string,
) {
  const [row] = await database
    .select(memberColumns)
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(and(eq(member.organizationId, teamId), eq(member.id, memberId)));
  return row;
}

async function findInviter(
  database: Database,
  userId: string,
): Promise<InvitationInviter> {
  const [row] = await database
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, userId));
  if (!row) throw new Error("An invitation has no inviter");
  return row;
}

export function betterAuthTeams(
  database: Database,
  auth: Auth,
  authOn: AuthOn,
  mailEnabled: boolean,
): TeamsPort {
  return {
    async role(teamId, userId) {
      const [row] = await database
        .select({ role: member.role })
        .from(member)
        .where(
          and(eq(member.organizationId, teamId), eq(member.userId, userId)),
        );
      return parseRole(row?.role);
    },
    async create(actor, name) {
      return translating(async () => {
        const created = await database.transaction((tx) =>
          authOn(tx).api.createOrganization({
            body: {
              name,
              slug: crypto.randomUUID().replaceAll("-", "").slice(0, 16),
              keepCurrentActiveOrganization: true,
            },
            headers: sessionOf(actor),
          }),
        );
        if (!created) throw new Error("Better Auth created no team");
        return toTeam({
          id: created.id,
          name: created.name,
          role: "owner",
          createdAt: created.createdAt,
        });
      });
    },
    async list(userId) {
      const rows = await database
        .select({
          id: organization.id,
          name: organization.name,
          createdAt: organization.createdAt,
          role: member.role,
        })
        .from(member)
        .innerJoin(organization, eq(member.organizationId, organization.id))
        .where(eq(member.userId, userId))
        .orderBy(organization.createdAt);
      return rows.map(toTeam);
    },
    async members(teamId) {
      const rows = await database
        .select(memberColumns)
        .from(member)
        .innerJoin(user, eq(member.userId, user.id))
        .where(eq(member.organizationId, teamId))
        .orderBy(member.createdAt);
      return rows.map(toMember);
    },
    async changeRole(actor, teamId, memberId, role) {
      return translating(async () => {
        // Better Auth authorizes against the member's team, not the team in the duang path.
        if (!(await findMember(database, teamId, memberId)))
          throw new TeamError({ code: "not_found" });
        await auth.api.updateMemberRole({
          body: { organizationId: teamId, memberId, role },
          headers: sessionOf(actor),
        });
        const changed = await findMember(database, teamId, memberId);
        if (!changed) throw new TeamError({ code: "not_found" });
        return toMember(changed);
      });
    },
    async removeMember(actor, teamId, memberId) {
      await translating(() =>
        database.transaction(async (tx) => {
          const [target] = await tx
            .select({ userId: member.userId })
            .from(member)
            .where(
              and(eq(member.id, memberId), eq(member.organizationId, teamId)),
            );
          if (!target) throw new TeamError({ code: "not_found" });
          await authOn(tx).api.removeMember({
            body: { organizationId: teamId, memberIdOrEmail: memberId },
            headers: sessionOf(actor),
          });
          // Keep the person signed in for their other teams; only clear an active selection of the
          // removed team (e.g. an in-flight OAuth team choice). Team routes, grants, device keys
          // and invitations enforce membership directly.
          await tx
            .update(session)
            .set({ activeOrganizationId: null })
            .where(
              and(
                eq(session.userId, target.userId),
                eq(session.activeOrganizationId, teamId),
              ),
            );
        }),
      );
    },
    async invite(actor, teamId, email, role, resend) {
      return translating(async () => {
        let mailFailed = false;
        const scoped = authOn(database, {
          onInvitationMailFailure: () => {
            mailFailed = true;
          },
        });
        const created = await scoped.api.createInvitation({
          body: { organizationId: teamId, email, role, resend },
          headers: sessionOf(actor),
        });
        if (!created) throw new Error("Better Auth created no invitation");
        const inviter = await findInviter(database, created.inviterId);
        const mailDelivery: MailDelivery = !mailEnabled
          ? "disabled"
          : mailFailed
            ? "failed"
            : "sent";
        return {
          invitation: toInvitation({ ...created, inviter }),
          mailDelivery,
        };
      });
    },
    async invitations(teamId) {
      const rows = await database
        .select({
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          status: invitation.status,
          expiresAt: invitation.expiresAt,
          createdAt: invitation.createdAt,
          inviterId: user.id,
          inviterName: user.name,
          inviterEmail: user.email,
        })
        .from(invitation)
        .innerJoin(user, eq(invitation.inviterId, user.id))
        .where(
          and(
            eq(invitation.organizationId, teamId),
            eq(invitation.status, "pending"),
            gt(invitation.expiresAt, new Date()),
          ),
        )
        .orderBy(invitation.createdAt);
      return rows.map((row) =>
        toInvitation({
          id: row.id,
          email: row.email,
          role: row.role,
          status: row.status,
          expiresAt: row.expiresAt,
          createdAt: row.createdAt,
          inviter: {
            id: row.inviterId,
            name: row.inviterName,
            email: row.inviterEmail,
          },
        }),
      );
    },
    async cancelInvitation(actor, teamId, invitationId) {
      await translating(async () => {
        // Better Auth authorizes against the invitation's own team, so the path must agree.
        const [row] = await database
          .select({ id: invitation.id })
          .from(invitation)
          .where(
            and(
              eq(invitation.id, invitationId),
              eq(invitation.organizationId, teamId),
            ),
          );
        if (!row) throw new TeamError({ code: "not_found" });
        await auth.api.cancelInvitation({
          body: { invitationId },
          headers: sessionOf(actor),
        });
      });
    },
    async previewInvitation(invitationId) {
      const [row] = await database
        .select({
          teamName: organization.name,
          role: invitation.role,
          expiresAt: invitation.expiresAt,
        })
        .from(invitation)
        .innerJoin(organization, eq(invitation.organizationId, organization.id))
        .where(
          and(
            eq(invitation.id, invitationId),
            eq(invitation.status, "pending"),
            gt(invitation.expiresAt, new Date()),
          ),
        );
      if (!row) throw new TeamError({ code: "not_found" });
      return {
        team: { name: row.teamName },
        role: checkedRole(row.role),
        expiresAt: row.expiresAt,
      };
    },
    async userInvitations(actor) {
      const [recipient] = await database
        .select({ email: user.email, emailVerified: user.emailVerified })
        .from(user)
        .where(eq(user.id, actor.userId));
      // Pending invitations are revealed only once the recipient has verified that address.
      if (!recipient?.emailVerified) return [];
      const rows = await database
        .select({
          id: invitation.id,
          teamId: organization.id,
          teamName: organization.name,
          role: invitation.role,
          expiresAt: invitation.expiresAt,
          createdAt: invitation.createdAt,
          inviterId: user.id,
          inviterName: user.name,
          inviterEmail: user.email,
        })
        .from(invitation)
        .innerJoin(organization, eq(invitation.organizationId, organization.id))
        .innerJoin(user, eq(invitation.inviterId, user.id))
        .where(
          and(
            eq(invitation.email, recipient.email.toLowerCase()),
            eq(invitation.status, "pending"),
            gt(invitation.expiresAt, new Date()),
          ),
        )
        .orderBy(invitation.createdAt);
      return rows.map(
        (row): UserInvitation => ({
          id: row.id,
          team: { id: row.teamId, name: row.teamName },
          role: checkedRole(row.role),
          inviter: {
            id: row.inviterId,
            name: row.inviterName,
            email: row.inviterEmail,
          },
          expiresAt: row.expiresAt,
          createdAt: row.createdAt,
        }),
      );
    },
    async describeInvitation(actor, invitationId) {
      return translating(async () => {
        const found = await auth.api
          .getInvitation({
            query: { id: invitationId },
            headers: sessionOf(actor),
          })
          .catch((error: unknown) => {
            // Better Auth gives this one refusal a message and no code, unlike the rest.
            if (
              error instanceof APIError &&
              error.body?.message === "Invitation not found!"
            )
              throw new TeamError({ code: "not_found" });
            throw error;
          });
        const role = parseRole(found.role);
        if (role === undefined) throw new Error("An invitation has no role");
        const inviter = await findInviter(database, found.inviterId);
        return {
          team: { id: found.organizationId, name: found.organizationName },
          role,
          inviter,
          expiresAt: found.expiresAt,
        };
      });
    },
    async acceptInvitation(actor, invitationId) {
      return translating(async () => {
        const accepted = await auth.api.acceptInvitation({
          body: { invitationId },
          headers: sessionOf(actor),
        });
        if (!accepted) throw new Error("Better Auth accepted nothing");
        const [team] = await database
          .select()
          .from(organization)
          .where(eq(organization.id, accepted.invitation.organizationId));
        if (!team) throw new Error("An accepted invitation has no team");
        return toTeam({
          id: team.id,
          name: team.name,
          role: accepted.member.role,
          createdAt: team.createdAt,
        });
      });
    },
    async rejectInvitation(actor, invitationId) {
      await translating(async () => {
        await auth.api
          .rejectInvitation({
            body: { invitationId },
            headers: sessionOf(actor),
          })
          .catch((error: unknown) => {
            if (
              error instanceof APIError &&
              error.body?.message === "Invitation not found!"
            )
              throw new TeamError({ code: "not_found" });
            throw error;
          });
      });
    },
  };
}

/**
 * Makes sure the deployment has the administrator it was set up with: the account is made with
 * this password when it does not exist, and made an administrator again when it does, so that
 * taking the role away cannot leave the deployment without one. An existing password is never
 * changed.
 */
/**
 * Fixed-window counter in `teams.rate_limit`. Returns `true` when the request is within `max`
 * attempts for the current window and `false` once the limit is exceeded.
 */
export async function allowRateLimited(
  database: Database,
  key: string,
  {
    windowMs,
    max,
    now = Date.now(),
  }: { readonly windowMs: number; readonly max: number; readonly now?: number },
): Promise<boolean> {
  const [row] = await database
    .insert(rateLimit)
    .values({
      id: crypto.randomUUID(),
      key,
      count: 1,
      lastRequest: now,
    })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`CASE WHEN ${now} - ${rateLimit.lastRequest} >= ${windowMs} THEN 1 ELSE ${rateLimit.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${now} - ${rateLimit.lastRequest} >= ${windowMs} THEN ${now} ELSE ${rateLimit.lastRequest} END`,
      },
    })
    .returning({ count: rateLimit.count });
  return (row?.count ?? 0) <= max;
}

export async function ensureAdministrator(
  database: Database,
  authOn: AuthOn,
  given: { readonly email: string; readonly password: string },
): Promise<void> {
  const email = given.email.trim().toLowerCase();
  await database.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(eq(user.email, email));
    if (found === undefined)
      await authOn(tx).api.createUser({
        body: { email, name: email, password: given.password, role: "admin" },
      });
    else if (found.role !== "admin")
      await tx.update(user).set({ role: "admin" }).where(eq(user.id, found.id));
  });
}

/** The name of a team, or nothing when there is no such team. */
export function teamNameOf(
  db: Database,
): (teamId: string) => Promise<string | undefined> {
  return async (teamId) => {
    const [team] = await db
      .select({ name: organization.name })
      .from(organization)
      .where(eq(organization.id, teamId));
    return team?.name;
  };
}
