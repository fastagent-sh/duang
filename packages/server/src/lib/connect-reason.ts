/** Why a connected account cannot be used, as a sentence; empty for a reason that is not known. */
export function connectReason(provider: string, reason: unknown): string {
  switch (reason) {
    case "credential_refused":
      return `${provider} refused the key connected to the team.`;
    case "authorization_revoked":
      return `${provider} revoked the access the team gave.`;
    case "missing_scopes":
      return `The access the team gave ${provider} is not enough for this call.`;
    case "expired":
      return `The access the team gave ${provider} has expired.`;
    case "deleted":
      return `The ${provider} account the team had was removed.`;
    default:
      return "";
  }
}
