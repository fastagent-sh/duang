import { type MicroUsd, MicroUsdSchema } from "@duang-ai/engine/money";
import { Schema } from "effect";
import { describe, expect, test } from "vitest";
import { type BillingOutcome, type Payer, settleCharge } from "./settlement";

const usd = Schema.decodeSync(MicroUsdSchema);

const settled = (
  payer: Payer,
  hold: number,
  charge: number,
  outcome: BillingOutcome,
) => settleCharge({ payer, hold: usd(hold), charge: usd(charge), outcome });

describe("what the team pays", () => {
  test("a success costs what the deployment asked", () => {
    const succeeded = { kind: "succeeded" } as const;
    expect(settled("duang", 10, 6, succeeded)).toEqual({
      kind: "settled",
      teamCharge: 6,
      refund: 4,
    });
    // What was used beyond what was held is the team's too: there is nothing of the hold to give back.
    expect(settled("duang", 10, 15, succeeded)).toEqual({
      kind: "settled",
      teamCharge: 15,
      refund: 0,
    });
  });

  test("a miss or a caller's error is charged only if the operation said so", () => {
    for (const outcome of [
      { kind: "no_result", disclosed: true },
      { kind: "failed", cause: "caller", disclosed: true },
    ] as const)
      expect(settled("duang", 10, 6, outcome)).toEqual({
        kind: "settled",
        teamCharge: 6,
        refund: 4,
      });
    for (const outcome of [
      { kind: "no_result", disclosed: false },
      { kind: "failed", cause: "caller", disclosed: false },
    ] as const)
      expect(settled("duang", 10, 6, outcome)).toEqual({
        kind: "settled",
        teamCharge: 0,
        refund: 10,
      });
  });

  test("duang's and the provider's failures are never charged, even when disclosed", () => {
    for (const cause of ["duang", "provider"] as const)
      expect(
        settled("duang", 10, 6, { kind: "failed", cause, disclosed: true }),
      ).toEqual({ kind: "settled", teamCharge: 0, refund: 10 });
  });

  test("a task that was never observed to end is refunded in full", () => {
    expect(settled("duang", 10, 0, { kind: "expired" })).toEqual({
      kind: "settled",
      teamCharge: 0,
      refund: 10,
    });
    expect(() => settled("duang", 10, 6, { kind: "expired" })).toThrow();
  });

  test("an unknown outcome refunds the hold in full and rejects non-zero charges", () => {
    expect(settled("duang", 10, 0, { kind: "unknown" })).toEqual({
      kind: "settled",
      teamCharge: 0,
      refund: 10,
    });
    expect(() => settled("duang", 10, 6, { kind: "unknown" })).toThrow();
    for (const payer of ["team", "none"] as const)
      expect(settled(payer, 0, 0, { kind: "unknown" })).toEqual({
        kind: "settled",
        teamCharge: 0,
        refund: 0,
      });
  });

  test("a team's own key or no key is not charged for", () => {
    for (const payer of ["team", "none"] as const)
      expect(settled(payer, 0, 0, { kind: "succeeded" })).toEqual({
        kind: "settled",
        teamCharge: 0,
        refund: 0,
      });
    expect(() => settled("team", 5, 0, { kind: "succeeded" })).toThrow();
    expect(() => settled("team", 0, 5, { kind: "succeeded" })).toThrow();
    expect(() =>
      settleCharge({
        payer: "duang",
        hold: -1 as MicroUsd,
        charge: usd(0),
        outcome: { kind: "succeeded" },
      }),
    ).toThrow("Invalid amount");
    expect(() =>
      settleCharge({
        payer: "duang",
        hold: usd(1),
        charge: 0.5 as MicroUsd,
        outcome: { kind: "succeeded" },
      }),
    ).toThrow("Invalid amount");
  });
});
