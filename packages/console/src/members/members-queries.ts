import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RequestError } from "../lib/http";
import {
  acceptInvitation,
  cancelInvitation,
  changeRole,
  describeInvitation,
  type Invitation,
  type InvitationOffer,
  type InvitationPreview,
  invite,
  listInvitations,
  listMembers,
  listUserInvitations,
  type MailDelivery,
  type Member,
  previewInvitation,
  type Role,
  rejectInvitation,
  removeMember,
  type UserInvitation,
} from "./members-requests";

export type {
  Invitation,
  InvitationOffer,
  InvitationPreview,
  MailDelivery,
  Member,
  Role,
  UserInvitation,
};

const membersOf = (teamId: string) => ["members", teamId] as const;
const invitationsOf = (teamId: string) => ["invitations", teamId] as const;
const USER_INVITATIONS = ["user-invitations"] as const;

export type MembersProblem = "unreachable" | "failed";

/** The people in a team. `members` is `undefined` until they are known or when they could not be. */
export function useMembers(teamId: string): {
  members: Member[] | undefined;
  problem: MembersProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: membersOf(teamId),
    queryFn: () => listMembers(teamId),
  });
  return {
    members: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

/** The invitations that wait, which only an owner may see; for anyone else nothing is asked. */
export function useInvitations(
  teamId: string,
  allowed: boolean,
): {
  invitations: Invitation[] | undefined;
  problem: MembersProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: invitationsOf(teamId),
    queryFn: () => listInvitations(teamId),
    enabled: allowed,
  });
  return {
    invitations: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

/** Pending invitations addressed to the signed-in person. */
export function useUserInvitations(enabled = true): {
  invitations: UserInvitation[] | undefined;
  problem: MembersProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: USER_INVITATIONS,
    queryFn: listUserInvitations,
    enabled,
  });
  return {
    invitations: query.data,
    problem: query.isError ? problemOf(query.error) : null,
    retry: () => void query.refetch(),
  };
}

export type MemberProblem =
  /** The person is not an owner, or not any longer. */
  | "forbidden"
  /** The member is no longer there. */
  | "gone"
  /** The team would be left without an owner. */
  | "last_owner"
  | MembersProblem;

export function useChangeRole(teamId: string): {
  changeRole(memberId: string, role: Role): void;
  problem: MemberProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (change: { memberId: string; role: Role }) =>
      changeRole(teamId, change.memberId, change.role),
    onSettled: () => client.invalidateQueries({ queryKey: membersOf(teamId) }),
  });
  return {
    changeRole: (memberId, role) => mutation.mutate({ memberId, role }),
    problem: mutation.isError ? problemOfMember(mutation.error) : null,
  };
}

export function useRemoveMember(teamId: string): {
  removeMember(memberId: string, then: () => void): void;
  pending: boolean;
  problem: MemberProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (memberId: string) => removeMember(teamId, memberId),
    onSettled: () => client.invalidateQueries({ queryKey: membersOf(teamId) }),
  });
  return {
    removeMember: (memberId, then) =>
      mutation.mutate(memberId, { onSuccess: then }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfMember(mutation.error) : null,
  };
}

export type InviteProblem =
  /** What was typed is not an email address. */
  | "email_invalid"
  | "already_member"
  | "already_invited"
  | "limit_reached"
  | "forbidden"
  | MembersProblem;

export function problemOfInvite(error: unknown): InviteProblem {
  const refused = refusalOf(error);
  if (refused?.status === 400) return "email_invalid";
  if (
    refused?.code === "already_member" ||
    refused?.code === "already_invited" ||
    refused?.code === "limit_reached"
  )
    return refused.code;
  if (refused?.status === 403) return "forbidden";
  return problemOf(error);
}

export function useInvite(teamId: string): {
  invite(
    email: string,
    role: Role,
    then: (made: {
      invitation: Invitation;
      mailDelivery: MailDelivery;
    }) => void,
    options?: { readonly resend?: boolean },
  ): void;
  inviteAsync(
    email: string,
    role: Role,
    options?: { readonly resend?: boolean },
  ): Promise<{ invitation: Invitation; mailDelivery: MailDelivery }>;
  pending: boolean;
  problem: InviteProblem | null;
  reset(): void;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (given: { email: string; role: Role; resend?: boolean }) =>
      invite(
        teamId,
        given.email,
        given.role,
        given.resend ? { resend: true } : {},
      ),
    onSettled: () =>
      client.invalidateQueries({ queryKey: invitationsOf(teamId) }),
  });
  return {
    invite: (email, role, then, options) =>
      mutation.mutate(
        { email, role, ...(options?.resend ? { resend: true } : {}) },
        { onSuccess: then },
      ),
    inviteAsync: (email, role, options) =>
      mutation.mutateAsync({
        email,
        role,
        ...(options?.resend ? { resend: true } : {}),
      }),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfInvite(mutation.error) : null,
    reset: () => mutation.reset(),
  };
}

export function useCancelInvitation(teamId: string): {
  cancelInvitation(invitationId: string, then?: () => void): void;
  pending: boolean;
  problem: MemberProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (invitationId: string) =>
      cancelInvitation(teamId, invitationId),
    onSettled: () =>
      client.invalidateQueries({ queryKey: invitationsOf(teamId) }),
  });
  return {
    cancelInvitation: (invitationId, then) =>
      mutation.mutate(
        invitationId,
        then === undefined ? undefined : { onSuccess: then },
      ),
    pending: mutation.isPending,
    problem: mutation.isError ? problemOfMember(mutation.error) : null,
  };
}

export type OfferProblem =
  /** The invitation is not there any more, or never was. */
  | "missing"
  /** The invitation is addressed to another account. */
  | "not_for_you"
  /** The signed-in account has not verified its email address. */
  | "email_not_verified"
  /** Preview requests exceeded the per-address rate limit. */
  | "too_many_requests"
  | MembersProblem;

/** Public summary for signed-out visitors; never returns an email or inviter. */
export function useInvitationPreview(
  invitationId: string,
  enabled: boolean,
): {
  preview: InvitationPreview | undefined;
  problem: OfferProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: ["invitation-preview", invitationId],
    queryFn: () => previewInvitation(invitationId),
    enabled,
  });
  return {
    preview: query.data,
    problem: query.isError ? problemOfOffer(query.error) : null,
    retry: () => void query.refetch(),
  };
}

/** What an invitation offers. `offer` is `undefined` until it is known or when it could not be. */
export function useInvitationOffer(
  invitationId: string,
  enabled = true,
): {
  offer: InvitationOffer | undefined;
  problem: OfferProblem | null;
  retry(): void;
} {
  const query = useQuery({
    queryKey: ["invitation", invitationId],
    queryFn: () => describeInvitation(invitationId),
    enabled,
  });
  return {
    offer: query.data,
    problem: query.isError ? problemOfOffer(query.error) : null,
    retry: () => void query.refetch(),
  };
}

export function useAcceptInvitation(invitationId?: string): {
  accept(then: (teamId: string) => void, id?: string): void;
  pending: boolean;
  pendingId: string | undefined;
  problem: OfferProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (id: string) => acceptInvitation(id),
    // The list has the team before anything goes to its page. No page of this one shows the list,
    // so the one that may be kept from before is fetched again even though nobody is looking at it.
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["teams"], refetchType: "all" }),
        client.invalidateQueries({ queryKey: USER_INVITATIONS }),
      ]),
  });
  return {
    accept: (then, id) => {
      const target = id ?? invitationId;
      if (target === undefined) return;
      mutation.mutate(target, { onSuccess: (team) => then(team.id) });
    },
    pending: mutation.isPending,
    pendingId: mutation.isPending ? mutation.variables : undefined,
    problem: mutation.isError ? problemOfOffer(mutation.error) : null,
  };
}

export function useRejectInvitation(invitationId?: string): {
  reject(then?: () => void, id?: string): void;
  pending: boolean;
  pendingId: string | undefined;
  problem: OfferProblem | null;
} {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (id: string) => rejectInvitation(id),
    onSuccess: (_data, id) =>
      Promise.all([
        client.invalidateQueries({ queryKey: USER_INVITATIONS }),
        client.invalidateQueries({ queryKey: ["invitation", id] }),
      ]),
  });
  return {
    reject: (then, id) => {
      const target = id ?? invitationId;
      if (target === undefined) return;
      mutation.mutate(
        target,
        then === undefined ? undefined : { onSuccess: then },
      );
    },
    pending: mutation.isPending,
    pendingId: mutation.isPending ? mutation.variables : undefined,
    problem: mutation.isError ? problemOfOffer(mutation.error) : null,
  };
}

function problemOf(error: unknown): MembersProblem {
  return error instanceof RequestError && error.failure.kind === "unreachable"
    ? "unreachable"
    : "failed";
}

function refusalOf(
  error: unknown,
): { status: number; code: string | undefined } | undefined {
  return error instanceof RequestError && error.failure.kind === "refused"
    ? { status: error.failure.status, code: error.failure.code }
    : undefined;
}

function problemOfMember(error: unknown): MemberProblem {
  const refused = refusalOf(error);
  if (refused?.code === "last_owner") return "last_owner";
  if (refused?.status === 403) return "forbidden";
  if (refused?.status === 404) return "gone";
  return problemOf(error);
}

function problemOfOffer(error: unknown): OfferProblem {
  const refused = refusalOf(error);
  if (refused?.status === 404) return "missing";
  if (refused?.status === 429) return "too_many_requests";
  if (refused?.status === 403) {
    if (refused.code === "email_not_verified") return "email_not_verified";
    return "not_for_you";
  }
  return problemOf(error);
}
