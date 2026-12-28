export const ROLES = ["owner", "member"] as const;
export type Role = (typeof ROLES)[number];

/**
 * Better Auth stores any string as a role, so every role that enters from outside is parsed
 * here, and the database refuses anything else.
 */
export function parseRole(value: unknown): Role | undefined {
  return ROLES.find((role) => role === value);
}

/** Members and invitations are managed by owners; everything else a team shows is for members. */
export function canManageTeam(role: Role): boolean {
  return role === "owner";
}
