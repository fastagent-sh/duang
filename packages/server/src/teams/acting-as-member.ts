import { APIError } from "better-auth/api";
import type { Database } from "../lib/database";
import type { Auth, AuthOptions } from "./auth";
import { TeamError, type TeamErrorCode } from "./error";
import type { SignedInUser } from "./principal";

/** Builds Better Auth on a database handle, which is a transaction when work must be atomic. */
export type AuthOn = (db: Database, options?: AuthOptions) => Auth;

const ERRORS: Readonly<Record<string, TeamErrorCode>> = {
  YOU_ARE_NOT_A_MEMBER_OF_THIS_ORGANIZATION: "not_found",
  ORGANIZATION_NOT_FOUND: "not_found",
  MEMBER_NOT_FOUND: "not_found",
  INVITATION_NOT_FOUND: "not_found",
  KEY_NOT_FOUND: "not_found",
  USER_NOT_MEMBER_OF_ORGANIZATION: "not_found",
  YOU_ARE_NOT_ALLOWED_TO_INVITE_USERS_TO_THIS_ORGANIZATION: "forbidden",
  YOU_ARE_NOT_ALLOWED_TO_INVITE_USER_WITH_THIS_ROLE: "forbidden",
  YOU_ARE_NOT_ALLOWED_TO_UPDATE_THIS_MEMBER: "forbidden",
  YOU_ARE_NOT_ALLOWED_TO_DELETE_THIS_MEMBER: "forbidden",
  YOU_ARE_NOT_ALLOWED_TO_CANCEL_THIS_INVITATION: "forbidden",
  YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION: "not_recipient",
  EMAIL_VERIFICATION_REQUIRED_FOR_INVITATION: "email_not_verified",
  EMAIL_VERIFICATION_REQUIRED_BEFORE_ACCEPTING_OR_REJECTING_INVITATION:
    "email_not_verified",
  USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION: "already_member",
  USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION: "already_invited",
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER: "last_owner",
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_WITHOUT_AN_OWNER: "last_owner",
  ORGANIZATION_MEMBERSHIP_LIMIT_REACHED: "limit_reached",
  INVITATION_LIMIT_REACHED: "limit_reached",
  INVALID_EMAIL: "invalid_email",
};

export async function translating<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof APIError) {
      const code = error.body?.code;
      const mapped = typeof code === "string" ? ERRORS[code] : undefined;
      if (mapped) throw new TeamError({ code: mapped });
    }
    const cause = error instanceof Error ? error.cause : undefined;
    if (
      typeof cause === "object" &&
      cause !== null &&
      "constraint" in cause &&
      cause.constraint === "team_requires_owner"
    )
      throw new TeamError({ code: "last_owner" });
    throw error;
  }
}

// Better Auth authorizes its own operations from the session it is shown, so an operation acts as
// the person whose session was checked, and only the cookie of that session is passed to it.
export function sessionOf(actor: SignedInUser): Headers {
  return new Headers({ cookie: actor.session.cookie });
}
