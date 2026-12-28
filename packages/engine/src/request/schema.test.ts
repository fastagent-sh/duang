import { describe, expect, test } from "vitest";
import { operation } from "../../test/fixtures";
import type { InputSchema, JsonSchema } from "../definition/definition";
import { validateInput } from "./input";

function withPayload(schema: JsonSchema) {
  return operation({
    name: "validate",
    meta: {
      summary: "A test operation.",
      description: "An operation made for a test.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: { body: schema },
      required: ["body"],
      additionalProperties: false,
    },
    request: { method: "POST", path: "/validate" },
  });
}
/** A body of this schema, whose references to its root are to the body. */
function withRoot(schema: InputSchema) {
  const { $defs, ...body } = schema;
  const rooted = JSON.parse(
    JSON.stringify(body).replaceAll('"$ref":"#"', '"$ref":"#/properties/body"'),
  );
  return operation({
    name: "tree",
    meta: {
      summary: "A test operation.",
      description: "An operation made for a test.",
    },
    effect: "read",
    input: {
      type: "object",
      properties: { body: rooted },
      required: ["body"],
      additionalProperties: false,
      ...($defs === undefined ? {} : { $defs }),
    },
    request: { method: "POST", path: "/tree" },
  });
}

describe("schema compatibility", () => {
  test("does not silently accept unsupported validation keywords, dialects or formats", () => {
    for (const schema of [
      { $dynamicRef: "#node" },
      { $schema: "http://json-schema.org/draft-07/schema#" },
      { $async: true },
      { minLenght: 2 },
    ] satisfies JsonSchema[])
      expect(() => withPayload(schema)).toThrow();
  });

  test("rejects reference cycles that never consume the instance and accepts recursion through properties and items", () => {
    const base = {
      type: "object",
      properties: { q: { type: "string" } },
    } as const;
    for (const cyclic of [
      { ...base, $ref: "#" },
      {
        ...base,
        $ref: "#/$defs/a",
        $defs: { a: { $ref: "#/$defs/b" }, b: { $ref: "#/$defs/a" } },
      },
      { ...base, allOf: [{ $ref: "#" }] },
      { ...base, not: { $ref: "#" } },
      { ...base, if: { $ref: "#" } },
    ] as const)
      expect(() => withRoot(cyclic)).toThrow();
    const tree = withRoot({
      type: "object",
      properties: {
        name: { type: "string" },
        child: { $ref: "#" },
        children: { type: "array", items: { $ref: "#" } },
      },
      additionalProperties: false,
    });
    expect(
      validateInput(tree, {
        body: { name: "root", child: { name: "a", children: [{ name: "b" }] } },
      }).kind,
    ).toBe("valid");
    expect(
      validateInput(tree, { body: { child: { children: [{ name: 1 }] } } }),
    ).toMatchObject({
      kind: "invalid_input",
      fields: [{ at: "/body/child/children/0/name" }],
    });
  });

  test("schema IDs cannot leak between catalogs and validators do not mutate frozen definitions", () => {
    const a = withPayload({
      $id: "https://schemas.test/shared",
      type: "string",
    });
    const b = withPayload({
      $id: "https://schemas.test/shared",
      type: "integer",
    });
    expect(validateInput(a, { body: "x" }).kind).toBe("valid");
    expect(validateInput(b, { body: "x" }).kind).toBe("invalid_input");
    expect(Object.isFrozen(a.input.properties)).toBe(true);
    expect(JSON.stringify(a)).not.toContain("__absolute_");
    expect(() =>
      withPayload({ $ref: "https://schemas.test/shared" }),
    ).toThrow();
  });
});
