import type { MemberActor } from "../lib/actor";
import { TeamError } from "./error";
import type { TeamGrants, TeamGrantsPort } from "./grants/grant";
import {
  checkedInput,
  emailAddress,
  resendFlag,
  teamName,
  teamRole,
} from "./input";
import { keyName } from "./keys/input";
import type {
  CreatedTeamKey,
  TeamKey,
  TeamKeys,
  TeamKeysPort,
} from "./keys/key";
import type { SignedInUser } from "./principal";
import { canManageTeam, type Role } from "./role";

export interface Team {
  readonly id: string;
  readonly name: string;
  readonly role: Role;
  readonly createdAt: Date;
}

export interface TeamMember {
  readonly id: string;
  readonly role: Role;
  readonly createdAt: Date;
  readonly user: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly image: string | null;
  };
}

export interface InvitationInviter {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export type MailDelivery = "sent" | "failed" | "disabled";

export interface Invitation {
  readonly id: string;
  readonly email: string;
  readonly role: Role;
  readonly status: string;
  readonly inviter: InvitationInviter;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}

/** What an invitation offers, as the person it is addressed to sees it before accepting. */
export interface InvitationOffer {
  readonly team: { readonly id: string; readonly name: string };
  readonly role: Role;
  readonly inviter: InvitationInviter;
  readonly expiresAt: Date;
}

/** What a signed-out visitor may see at an invitation link: never an email address or inviter. */
export interface InvitationPreview {
  readonly team: { readonly name: string };
  readonly role: Role;
  readonly expiresAt: Date;
}

/** A pending invitation addressed to the signed-in user. */
export interface UserInvitation {
  readonly id: string;
  readonly team: { readonly id: string; readonly name: string };
  readonly role: Role;
  readonly inviter: InvitationInviter;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}

export interface InvitationDelivery {
  readonly invitation: Invitation;
  readonly mailDelivery: MailDelivery;
}

/** Each operation that changes something acts as the person it is given. */
export interface TeamsPort {
  role(teamId: string, userId: string): Promise<Role | undefined>;
  create(user: SignedInUser, name: string): Promise<Team>;
  list(userId: string): Promise<readonly Team[]>;
  members(teamId: string): Promise<readonly TeamMember[]>;
  changeRole(
    user: SignedInUser,
    teamId: string,
    memberId: string,
    role: Role,
  ): Promise<TeamMember>;
  removeMember(
    user: SignedInUser,
    teamId: string,
    memberId: string,
  ): Promise<void>;
  invite(
    user: SignedInUser,
    teamId: string,
    email: string,
    role: Role,
    resend: boolean,
  ): Promise<InvitationDelivery>;
  invitations(teamId: string): Promise<readonly Invitation[]>;
  cancelInvitation(
    user: SignedInUser,
    teamId: string,
    invitationId: string,
  ): Promise<void>;
  previewInvitation(invitationId: string): Promise<InvitationPreview>;
  userInvitations(user: SignedInUser): Promise<readonly UserInvitation[]>;
  describeInvitation(
    user: SignedInUser,
    invitationId: string,
  ): Promise<InvitationOffer>;
  acceptInvitation(user: SignedInUser, invitationId: string): Promise<Team>;
  rejectInvitation(user: SignedInUser, invitationId: string): Promise<void>;
}

export interface TeamManager {
  changeRole(memberId: string, role: Role): Promise<TeamMember>;
  removeMember(memberId: string): Promise<void>;
  invite(
    email: string,
    role: Role,
    resend: boolean,
  ): Promise<InvitationDelivery>;
  invitations(): Promise<readonly Invitation[]>;
  cancelInvitation(invitationId: string): Promise<void>;
}

export interface TeamMembership {
  readonly keys: TeamKeys;
  readonly grants: TeamGrants;
  /** Checked against the current session and the team, never taken from request input. */
  readonly actor: MemberActor;
  members(): Promise<readonly TeamMember[]>;
  manager(): TeamManager;
}

export interface SignedInTeams {
  create(name: string): Promise<Team>;
  list(): Promise<readonly Team[]>;
  invitations(): Promise<readonly UserInvitation[]>;
  describeInvitation(invitationId: string): Promise<InvitationOffer>;
  acceptInvitation(invitationId: string): Promise<Team>;
  rejectInvitation(invitationId: string): Promise<void>;
  member(teamId: string): Promise<TeamMembership>;
}

/** Request-scoped: membership capabilities must not outlive their request. */
export interface Teams {
  previewInvitation(invitationId: string): Promise<InvitationPreview>;
  signedIn(user: SignedInUser): SignedInTeams;
}

/** A membership capability can only be obtained for a person whose session was checked. */
export function createTeams(
  port: TeamsPort,
  keys: TeamKeysPort,
  grants: TeamGrantsPort,
): Teams {
  return {
    previewInvitation: (invitationId: string) =>
      port.previewInvitation(invitationId),
    signedIn(user) {
      return {
        create: async (name: string) =>
          port.create(user, checkedInput(teamName, name, "name")),
        list: () => port.list(user.userId),
        invitations: () => port.userInvitations(user),
        describeInvitation: (invitationId: string) =>
          port.describeInvitation(user, invitationId),
        acceptInvitation: (invitationId: string) =>
          port.acceptInvitation(user, invitationId),
        rejectInvitation: (invitationId: string) =>
          port.rejectInvitation(user, invitationId),
        async member(teamId: string) {
          const role = await port.role(teamId, user.userId);
          if (!role) throw new TeamError({ code: "not_found" });
          const memberKeys: TeamKeys = {
            create: async (name: string): Promise<CreatedTeamKey> =>
              keys.create(user, teamId, checkedInput(keyName, name, "name")),
            list: (): Promise<readonly TeamKey[]> => keys.list(teamId),
            rename: async (keyId: string, name: string): Promise<TeamKey> =>
              keys.rename(
                user,
                teamId,
                keyId,
                checkedInput(keyName, name, "name"),
              ),
            revoke: (keyId: string): Promise<void> =>
              keys.revoke(user, teamId, keyId),
          };
          const memberGrants: TeamGrants = {
            list: () => grants.list(teamId),
            async revoke(grantId) {
              const owner = await grants.ownerOf(teamId, grantId);
              if (owner === undefined)
                throw new TeamError({ code: "not_found" });
              // An approval is its person's to withdraw, and a team's owners may withdraw any.
              if (owner !== user.userId && !canManageTeam(role))
                throw new TeamError({ code: "forbidden" });
              await grants.revoke(user.userId, teamId, grantId);
            },
          };
          return {
            keys: memberKeys,
            grants: memberGrants,
            actor: { kind: "member", teamId, userId: user.userId },
            members: () => port.members(teamId),
            manager() {
              if (!canManageTeam(role))
                throw new TeamError({ code: "forbidden" });
              return {
                changeRole: async (memberId: string, newRole: Role) =>
                  port.changeRole(
                    user,
                    teamId,
                    memberId,
                    checkedInput(teamRole, newRole, "role"),
                  ),
                removeMember: (memberId: string) =>
                  port.removeMember(user, teamId, memberId),
                invite: async (
                  email: string,
                  invitedRole: Role,
                  resend: boolean,
                ) =>
                  port.invite(
                    user,
                    teamId,
                    checkedInput(emailAddress, email, "email"),
                    checkedInput(teamRole, invitedRole, "role"),
                    checkedInput(resendFlag, resend, "resend"),
                  ),
                invitations: () => port.invitations(teamId),
                cancelInvitation: (invitationId: string) =>
                  port.cancelInvitation(user, teamId, invitationId),
              };
            },
          };
        },
      };
    },
  };
}
