import { describe, expect, test } from "vitest";
import { operation, search } from "../../test/fixtures";
import { validateInput } from "./input";

describe("input validation", () => {
  test("validates local refs and formats, without coercion, defaults or removal", () => {
    const op = operation({
      ...search,
      input: {
        type: "object",
        properties: {
          query: {
            type: "object",
            properties: {
              email: { $ref: "#/$defs/email" },
              limit: { type: "integer", default: 10 },
            },
            required: ["email"],
          },
        },
        $defs: { email: { type: "string", format: "email" } },
        required: ["query"],
        additionalProperties: false,
      },
      request: { method: "GET", path: "/find" },
    });
    const query = { email: "a@example.test" };
    expect(validateInput(op, { query })).toEqual({
      kind: "valid",
      input: { path: {}, query, headers: {} },
    });
    expect(query).not.toHaveProperty("limit");
    expect(validateInput(op, { query: { ...query, limit: "3" } }).kind).toBe(
      "invalid_input",
    );
    expect(validateInput(op, { query: { email: "invalid" } }).kind).toBe(
      "invalid_input",
    );
  });
  test("rejects non-JSON values and non-object input, and detaches accepted input", () => {
    const op = operation();
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    const sparse = Object.assign(new Array(1), { extra: "lost" });
    const path = { customerId: "1" };
    for (const value of [
      null,
      [],
      "q",
      { path, body: { query: undefined } },
      { path, body: { query: Number.NaN } },
      { path, body: { query: new Date() } },
      cyclic,
      { path, body: { query: () => "q" } },
      { path, body: { query: 1n } },
      { path, body: { query: "q" }, query: { tag: sparse } },
    ]) {
      expect(validateInput(op, value).kind).toBe("invalid_input");
    }
    const input = { path, body: { query: "q" }, query: { tag: ["a"] } };
    const result = validateInput(op, input);
    input.query.tag.push("b");
    expect(result).toMatchObject({
      kind: "valid",
      input: { query: { tag: ["a"] } },
    });
  });
  test("a part the schema does not name is refused, and a parameter it does not describe is kept", () => {
    expect(
      validateInput(operation(), {
        path: { customerId: "1" },
        body: { query: "q" },
        cookies: { session: "x" },
      }),
    ).toMatchObject({ kind: "invalid_input", fields: [{ at: "/cookies" }] });
    expect(
      validateInput(operation(), {
        path: { customerId: "1", other: "x" },
        body: { query: "q" },
      }),
    ).toMatchObject({ kind: "invalid_input", fields: [{ at: "/path/other" }] });
    expect(
      validateInput(operation(), {
        path: { customerId: "1" },
        query: { undocumented: true },
        body: { query: "q", also: 1 },
      }),
    ).toMatchObject({
      kind: "valid",
      input: { query: { undocumented: true }, body: { also: 1 } },
    });
  });
});
