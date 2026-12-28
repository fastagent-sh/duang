import { Result, Schema } from "effect";

const MILLION = 1_000_000;

export class InvalidUsdAmountError extends Schema.TaggedError<
  InvalidUsdAmountError,
  { readonly brand: unique symbol }
>()("InvalidUsdAmount", { message: Schema.String }) {}

/**
 * Whole millionths of a US dollar, the unit of every amount inside duang. A JavaScript number is
 * exact for these as long as it stays a safe integer, which every constructor here enforces.
 */
export const MicroUsdSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
).pipe(Schema.brand("MicroUsd"));

export type MicroUsd = typeof MicroUsdSchema.Type;

export const ZERO_MICRO_USD: MicroUsd = Schema.decodeSync(MicroUsdSchema)(0);

export const isMicroUsd: (value: unknown) => value is MicroUsd =
  Schema.is(MicroUsdSchema);

export function microUsd(
  value: number,
): Result.Result<MicroUsd, InvalidUsdAmountError> {
  return isMicroUsd(value)
    ? Result.succeed(value)
    : Result.fail(new InvalidUsdAmountError({ message: "Invalid USD amount" }));
}

export function addMicroUsd(
  left: MicroUsd,
  right: MicroUsd,
): Result.Result<MicroUsd, InvalidUsdAmountError> {
  return microUsd(left + right);
}

/** Sums micro-dollar amounts, throwing if the total exceeds `Number.MAX_SAFE_INTEGER`. */
export function sumMicroUsd(values: Iterable<MicroUsd>): MicroUsd {
  let total: MicroUsd = ZERO_MICRO_USD;
  for (const value of values)
    total = Result.getOrThrow(addMicroUsd(total, value));
  return total;
}

/** Clamped at zero: `max(0, left - right)`. */
export function subtractMicroUsd(left: MicroUsd, right: MicroUsd): MicroUsd {
  return Schema.decodeSync(MicroUsdSchema)(Math.max(0, left - right));
}

/**
 * Accepts a decimal string or number with at most 6 decimals. More precision is refused instead of
 * rounded, so a price or limit never silently becomes a different amount.
 */
export function parseUsd(
  value: string | number,
): Result.Result<MicroUsd, InvalidUsdAmountError> {
  // A number's shortest string is what the author wrote, so 0.1 + 0.2 and 1e-7 are refused.
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(
    typeof value === "number" ? String(value) : value,
  );
  if (match === null)
    return Result.fail(
      new InvalidUsdAmountError({ message: "Invalid USD amount" }),
    );
  const [, whole = "", fraction = ""] = match;
  return microUsd(Number(whole) * MILLION + Number(fraction.padEnd(6, "0")));
}

/** The shortest decimal string: `8900` is `"0.0089"` and zero is `"0"`. */
export function formatUsd(amount: MicroUsd): string {
  if (!isMicroUsd(amount)) throw new Error("Invalid USD amount");
  const whole = Math.floor(amount / MILLION);
  const fraction = String(amount % MILLION)
    .padStart(6, "0")
    .replace(/0+$/, "");
  return fraction === "" ? String(whole) : `${whole}.${fraction}`;
}
