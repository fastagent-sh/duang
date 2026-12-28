import { describe, expect, it, test } from "@effect/vitest";
import { Result } from "effect";
import fc from "fast-check";
import {
  addMicroUsd,
  formatUsd,
  InvalidUsdAmountError,
  isMicroUsd,
  MicroUsdSchema,
  parseUsd,
  subtractMicroUsd,
  ZERO_MICRO_USD,
} from "./money";

describe("USD amounts", () => {
  test("parse to whole micro-dollars from strings and numbers", () => {
    for (const [given, micro] of [
      ["0", 0],
      ["0.0089", 8900],
      ["1", 1_000_000],
      ["12.345678", 12_345_678],
      ["0.000001", 1],
      [0.007, 7000],
      [5, 5_000_000],
      ["9007199254.740991", Number.MAX_SAFE_INTEGER],
    ] as const) {
      const parsed = parseUsd(given);
      expect(Result.isSuccess(parsed), String(given)).toBe(true);
      if (Result.isSuccess(parsed)) {
        expect(parsed.success).toBe(micro);
        expect(isMicroUsd(parsed.success)).toBe(true);
      }
    }
  });

  test("more precision, other notations and unsafe sizes are refused, never rounded", () => {
    for (const given of [
      "",
      " 1",
      "1.",
      ".5",
      "-1",
      "1e-7",
      "0.1234567",
      "9007199254.740992",
      1e-7,
      1e21,
      0.1 + 0.2,
      -0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      const parsed = parseUsd(given);
      expect(Result.isFailure(parsed), String(given)).toBe(true);
      if (Result.isFailure(parsed)) {
        expect(parsed.failure).toBeInstanceOf(InvalidUsdAmountError);
        expect(parsed.failure._tag).toBe("InvalidUsdAmount");
      }
    }
  });

  it.prop(
    "formatUsd and parseUsd round-trip every branded MicroUsd without precision loss",
    { amount: MicroUsdSchema },
    ({ amount }) => {
      const formatted = formatUsd(amount);
      expect(formatted).toMatch(/^\d+(?:\.\d{1,6})?$/);
      if (formatted.includes(".")) expect(formatted.endsWith("0")).toBe(false);
      const parsed = parseUsd(formatted);
      expect(Result.isSuccess(parsed)).toBe(true);
      if (Result.isSuccess(parsed)) expect(parsed.success).toBe(amount);
    },
  );

  it.prop(
    "micro-dollar addition and clamped subtraction stay within safe integer bounds",
    { left: MicroUsdSchema, right: MicroUsdSchema },
    ({ left, right }) => {
      expect(subtractMicroUsd(left, left)).toBe(ZERO_MICRO_USD);
      const diff = subtractMicroUsd(left, right);
      expect(isMicroUsd(diff)).toBe(true);
      expect(diff).toBe(Math.max(0, left - right));

      const sum = addMicroUsd(left, right);
      if (Number.isSafeInteger(left + right)) {
        expect(Result.isSuccess(sum)).toBe(true);
        if (Result.isSuccess(sum)) expect(sum.success).toBe(left + right);
      } else {
        expect(Result.isFailure(sum)).toBe(true);
      }
    },
  );

  test("decimal strings with more than 6 fractional digits are always rejected", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.stringMatching(/^\d{7,12}$/),
        (whole, fraction) => {
          const parsed = parseUsd(`${whole}.${fraction}`);
          expect(Result.isFailure(parsed)).toBe(true);
        },
      ),
    );
  });
});
