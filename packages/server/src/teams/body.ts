import { Schema } from "effect";
import { emailAddress, resendFlag, teamName, teamRole } from "./input";

export const teamBody = Schema.Struct({ name: teamName });
export const roleBody = Schema.Struct({ role: teamRole });
export const invitationBody = Schema.Struct({
  email: emailAddress,
  role: teamRole,
  resend: Schema.optionalKey(resendFlag),
});
