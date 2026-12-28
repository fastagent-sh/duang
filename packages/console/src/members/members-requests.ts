import type {
  CreatedInvitation as CreatedInvitationAnswer,
  Invitation as InvitationAnswer,
  InvitationList,
  InvitationOffer as InvitationOfferAnswer,
  InvitationPreview as InvitationPreviewAnswer,
  Member as MemberAnswer,
  MemberList,
  Role as RoleAnswer,
  Team,
  UserInvitation as UserInvitationAnswer,
  UserInvitationList,
} from "@duang-ai/api/management";
import {
  assertLength,
  encodeSegment,
  request,
  requestDone,
  requestMailOutcome,
} from "../lib/http";

export type Member = MemberAnswer;
export type Invitation = InvitationAnswer;
export type CreatedInvitation = CreatedInvitationAnswer;
export type InvitationOffer = InvitationOfferAnswer;
export type InvitationPreview = InvitationPreviewAnswer;
export type UserInvitation = UserInvitationAnswer;
export type Role = RoleAnswer;
export type MailDelivery = "sent" | "failed" | "disabled";

export async function listMembers(teamId: string): Promise<Member[]> {
  const found = await request<MemberList>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/members`,
  });
  return [...found.members];
}

export async function changeRole(
  teamId: string,
  memberId: string,
  role: Role,
): Promise<Member> {
  return request<Member>({
    method: "PATCH",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/members/${encodeSegment(memberId, "member_id")}`,
    body: { role },
  });
}

export async function removeMember(
  teamId: string,
  memberId: string,
): Promise<void> {
  return requestDone({
    method: "DELETE",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/members/${encodeSegment(memberId, "member_id")}`,
  });
}

export async function listInvitations(teamId: string): Promise<Invitation[]> {
  const found = await request<InvitationList>({
    method: "GET",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/invitations`,
  });
  return [...found.invitations];
}

/**
 * Invites someone or resends an existing invitation. When the server made the invitation but could
 * not send the email it answers 503 with `MailFailure` carrying the created invitation so its link
 * can still be shared.
 */
export async function invite(
  teamId: string,
  email: string,
  role: Role,
  options: { readonly resend?: boolean } = {},
): Promise<{ invitation: Invitation; mailDelivery: MailDelivery }> {
  assertLength(email, 0, 254, "email");
  const outcome = await requestMailOutcome<CreatedInvitation>({
    method: "POST",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/invitations`,
    body: {
      email,
      role,
      ...(options.resend ? { resend: true } : {}),
    },
  });
  if (outcome.kind === "mail_failure")
    return {
      invitation: outcome.failure.invitation,
      mailDelivery: "failed",
    };
  const { mail_delivery, ...item } = outcome.value;
  return { invitation: item, mailDelivery: mail_delivery };
}

export async function cancelInvitation(
  teamId: string,
  invitationId: string,
): Promise<void> {
  return requestDone({
    method: "DELETE",
    path: `/v1/teams/${encodeSegment(teamId, "team_id")}/invitations/${encodeSegment(invitationId, "invitation_id")}`,
  });
}

export async function listUserInvitations(): Promise<UserInvitation[]> {
  const found = await request<UserInvitationList>({
    method: "GET",
    path: "/v1/invitations",
  });
  return [...found.invitations];
}

export async function previewInvitation(
  id: string,
): Promise<InvitationPreview> {
  return request<InvitationPreview>({
    method: "GET",
    path: `/v1/invitations/${encodeSegment(id, "invitation_id")}/preview`,
  });
}

export async function describeInvitation(id: string): Promise<InvitationOffer> {
  return request<InvitationOffer>({
    method: "GET",
    path: `/v1/invitations/${encodeSegment(id, "invitation_id")}`,
  });
}

export async function acceptInvitation(id: string): Promise<Team> {
  return request<Team>({
    method: "POST",
    path: `/v1/invitations/${encodeSegment(id, "invitation_id")}/accept`,
  });
}

export async function rejectInvitation(id: string): Promise<void> {
  return requestDone({
    method: "POST",
    path: `/v1/invitations/${encodeSegment(id, "invitation_id")}/reject`,
  });
}
