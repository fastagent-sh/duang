import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { operation, search } from "../../test/fixtures";
import {
  at,
  type CostDefinition,
  DefinitionError,
  type Input,
  type Json,
  type ProviderResponse,
} from "../definition/definition";
import { providerCostOf, withoutCost } from "./cost";

// As Serper does: every response says how many of its credits the search took.
const credits: CostDefinition = {
  amount: ({ response }) => {
    const said = at(response.body, "credits");
    return typeof said === "number" ? said : null;
  },
  unit: "credits",
  fields: ["credits"],
};
const input: Input = {
  path: { customerId: "c1" },
  query: {},
  headers: {},
  body: { query: "duang" },
};
const answer = (body: unknown): ProviderResponse => ({
  status: 200,
  headers: {},
  body: body as ProviderResponse["body"],
});

describe("what the provider said it charged", () => {
  const charged = operation({ ...search, cost: credits });

  test("is read from the response, in the provider's own unit", () => {
    expect(
      providerCostOf(charged, input, answer({ results: [], credits: 1 })),
    ).toEqual({ amount: "1", unit: "credits" });
    const dollars = operation({
      ...search,
      cost: {
        amount: ({ response }) =>
          at(response.body, "costDollars", "total") as number | null,
        unit: "usd",
        fields: ["costDollars"],
      },
    });
    expect(
      providerCostOf(dollars, input, answer({ costDollars: { total: 0.005 } })),
    ).toEqual({ amount: "0.005", unit: "usd" });
  });
});

// What an account was charged is not the caller's to see, wherever the provider says it: beside
// what the caller needs (OpenAlex's `meta.cost_usd` is by `meta.count`) or in each of a list's
// elements (DataForSEO's `tasks[].cost`).
describe("what the caller gets of an answer that says its cost", () => {
  const nested = operation({
    ...search,
    cost: {
      amount: () => null,
      unit: "usd",
      fields: ["cost", "meta.cost_usd", "tasks[].cost"],
    },
  });

  test("lacks the cost wherever it is said, and keeps what is beside it", () => {
    const body = {
      cost: 0.3,
      meta: { count: 7, cost_usd: 0.001 },
      tasks: [
        { id: "a", cost: 0.1 },
        { id: "b", cost: 0.2 },
      ],
    };
    expect(withoutCost(nested, body as never)).toEqual({
      meta: { count: 7 },
      tasks: [{ id: "a" }, { id: "b" }],
    });
  });

  test("withoutCost strips declared cost fields without mutating input or dropping siblings, and is idempotent", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 10_000, noNaN: true }),
        fc.integer({ min: 0, max: 1000 }),
        fc.array(
          fc.record({
            id: fc.string({ minLength: 1, maxLength: 12 }),
            cost: fc.double({ min: 0, max: 100, noNaN: true }),
          }),
          { maxLength: 8 },
        ),
        (topCost, count, tasks) => {
          const original = {
            cost: topCost,
            keep: "value",
            meta: { count, cost_usd: topCost },
            tasks,
          };
          const snapshot = structuredClone(original);
          const stripped = withoutCost(nested, original as unknown as Json);
          expect(original).toEqual(snapshot);
          expect(stripped).toEqual({
            keep: "value",
            meta: { count },
            tasks: tasks.map(({ id }) => ({ id })),
          });
          expect(withoutCost(nested, stripped)).toEqual(stripped);
        },
      ),
    );
  });

  test("providerCostOf formats valid non-negative finite amounts without exponents and rejects invalid numbers", () => {
    const dollars = operation({
      ...search,
      cost: {
        amount: ({ response }) => at(response.body, "cost") as number | null,
        unit: "usd",
        fields: ["cost"],
      },
    });
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000 }),
        fc.integer({ min: 0, max: 999_999 }),
        (whole, micro) => {
          const amount = whole + micro / 1_000_000;
          const reported = providerCostOf(
            dollars,
            input,
            answer({ cost: amount }),
          );
          expect(reported).toBeDefined();
          expect(reported?.unit).toBe("usd");
          expect(reported?.amount).toMatch(/^\d+(?:\.\d+)?$/);
          expect(Number(reported?.amount)).toBeCloseTo(amount, 6);
        },
      ),
    );
    fc.assert(
      fc.property(
        fc.oneof(
          fc.double({ max: -0.000001, noNaN: true }),
          fc.constant(Number.NaN),
          fc.constant(Number.POSITIVE_INFINITY),
          fc.constant(Number.MAX_SAFE_INTEGER + 2),
        ),
        (invalid) => {
          expect(() =>
            providerCostOf(dollars, input, answer({ cost: invalid })),
          ).toThrow(DefinitionError);
        },
      ),
    );
  });
});
