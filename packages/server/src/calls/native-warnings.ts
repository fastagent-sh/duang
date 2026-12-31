import type { NativeWarning } from "@duang-ai/api";
import type { Operation } from "@duang-ai/engine/definition";
import type { InputValidation } from "@duang-ai/engine/input";
import type { SendResult } from "../credentials/service";

/** Only codes and schema-owned pointers are kept with the receipt, never validator text. */
export type WarningRef = Pick<NativeWarning, "at" | "code"> & {
  readonly write?: true;
};

export function nativeWarnings(
  operation: Operation,
  read: Extract<InputValidation, { kind: "valid" }>,
): readonly WarningRef[] {
  const warnings: WarningRef[] = (read.warnings ?? []).map(({ code, at }) => ({
    code,
    at: `/request${at}`,
  }));
  if (read.schemaMismatch && operation.pagination !== undefined)
    warnings.push({ code: "automatic_pagination_unavailable", at: "/request" });
  if (operation.effect === "write" && warnings[0])
    warnings[0] = { ...warnings[0], write: true };
  return warnings;
}

const messages = {
  unknown_parameter:
    "Undocumented parameter. The provider may reject or ignore it.",
  invalid_enum: "Value outside the documented choices.",
  out_of_range: "Value outside the documented limits.",
  invalid_type: "Type differs from the documented type.",
  invalid_format: "Format differs from the documented format.",
  missing_required: "A documented required field is missing.",
  schema_mismatch: "Input differs from the documented schema.",
  automatic_pagination_unavailable:
    "Duang cannot generate next_page for this input. Check the provider's pagination instructions.",
} satisfies Record<NativeWarning["code"], string>;

export function warningFields(warnings: readonly WarningRef[] | undefined) {
  if (!warnings?.length) return {};
  return {
    warnings: warnings.map(({ code, at, write }) => ({
      code,
      at,
      message: write
        ? `${messages[code]} Check the write scope: ignored filters can affect more records than intended.`
        : messages[code],
    })),
  };
}

/** Transport status is not evidence that the provider applied a parameter. */
export function nativeObservation(
  warnings: readonly WarningRef[] | undefined,
  sent: SendResult | undefined,
) {
  const schema = !warnings?.length
    ? "matched"
    : warnings.every(
          (one) =>
            one.code === "unknown_parameter" ||
            one.code === "automatic_pagination_unavailable",
        )
      ? "unknown_parameter"
      : "mismatch";
  const upstream =
    sent?.kind !== "response"
      ? (sent?.kind ?? "no_answer")
      : sent.content.http.status < 300
        ? "http_2xx"
        : sent.content.http.status < 400
          ? "http_3xx"
          : sent.content.http.status < 500
            ? "http_4xx"
            : "http_5xx";
  return { schema, upstream } as const;
}
