import { Schema } from "effect";

export const TeamErrorCodeSchema = Schema.Literals([
  "forbidden",
  "not_recipient",
  "email_not_verified",
  "not_found",
  "last_owner",
  "already_member",
  "already_invited",
  "limit_reached",
  "invalid_email",
  "invalid_input",
]);
export type TeamErrorCode = typeof TeamErrorCodeSchema.Type;

export const TeamErrorFieldSchema = Schema.Literals([
  "name",
  "email",
  "role",
  "resend",
]);
export type TeamErrorField = typeof TeamErrorFieldSchema.Type;

export class TeamError extends Schema.TaggedError<
  TeamError,
  { readonly brand: unique symbol }
>()("TeamError", {
  code: TeamErrorCodeSchema,
  field: Schema.optionalKey(TeamErrorFieldSchema),
}) {
  override get message(): string {
    return this.code;
  }
}
