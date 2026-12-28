/** The address a person follows to accept an invitation: the console's own, at the invitation. */
export function invitationLink(invitationId: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/invitations/${encodeURIComponent(invitationId)}`;
}
