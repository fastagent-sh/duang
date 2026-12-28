import { Result, Schema, SchemaGetter } from "effect";
import { boundedName } from "../lib/bounded-name";
import { TeamError } from "./error";
import { ROLES } from "./role";

export const teamName = boundedName(100);
export const emailAddress = Schema.String.pipe(
  Schema.decodeTo(
    Schema.String.check(
      Schema.isMaxLength(254),
      Schema.isPattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/),
    ),
    {
      decode: SchemaGetter.transform((value: string) =>
        value.trim().toLowerCase(),
      ),
      encode: SchemaGetter.passthrough(),
    },
  ),
);
export const teamRole = Schema.Literals([...ROLES]);
export const resendFlag = Schema.Boolean;

export function checkedInput<
  S extends Schema.Top & { readonly DecodingServices: never },
>(
  schema: S,
  value: unknown,
  field: "name" | "email" | "role" | "resend",
): S["Type"] {
  const result = Schema.decodeUnknownResult(schema)(value);
  if (Result.isFailure(result))
    throw new TeamError({ code: "invalid_input", field });
  return result.success;
}
