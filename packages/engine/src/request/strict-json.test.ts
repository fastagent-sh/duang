import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { parseStrictJson, StrictJsonError } from "./strict-json";

describe("strict JSON parsing", () => {
  test("preserves JSON values, escapes and legal whitespace", () => {
    for (const text of [
      "null",
      "true",
      "false",
      "0",
      "-0",
      "123",
      "-12.5",
      "1e2",
      "1E-2",
      "1e+3",
      "1.00",
      "0.00100",
      "1000e-3",
      "-0.0e99",
      "1.25e+0003",
      "9007199254740992",
      '""',
      '"plain 🦆"',
      '"\\uD83E\\uDD86"',
      '"\\u0000"',
      '"\\"\\\\\\/\\b\\f\\n\\r\\t"',
      '"a\\"b"',
      '"x\\\\"',
      "[]",
      "{}",
      '[1, true, null, "x", {}]',
      '{"a":1,"nested":{"a":2},"constructor":"ordinary","toString":3}',
      ' \t\r\n { "a" : [1, 2], "b": {} } \t\n',
      '{"": false, "a/b~c": [0]}',
    ])
      expect(parseStrictJson(text)).toEqual(JSON.parse(text));
  });

  test("rejects duplicate keys before either value can win, including escaped keys and nested objects", () => {
    for (const text of [
      '{"limit":1,"limit":1000}',
      '{"limit":1,"\\u006cimit":1000}',
      '{"a":[{"x":0,"x":1}]}',
      '{"toString":0,"toString":1}',
      '{"":0,"":1}',
    ])
      expect(() => parseStrictJson(text)).toThrow("must not repeat a JSON key");
  });

  test("refuses prototype keys at any depth rather than changing an object's prototype", () => {
    for (const text of [
      '{"__proto__": {"polluted":true}}',
      '{"x":[{"__proto__":0}]}',
      '{"\\u005f_proto__":null}',
    ])
      expect(() => parseStrictJson(text)).toThrow(
        "must not use __proto__ as a key",
      );
    expect(Object.hasOwn({}, "polluted")).toBe(false);
  });

  test("rejects malformed grammar, trailing input, non-JSON whitespace and nonfinite numbers", () => {
    for (const text of [
      "",
      " ",
      "undefined",
      "NaN",
      "Infinity",
      "-Infinity",
      "+1",
      "01",
      "-01",
      ".5",
      "1.",
      "1e",
      "1e+",
      "1e999",
      "-1e999",
      "0x10",
      "truefalse",
      "true false",
      "null[]",
      "1 2",
      "[",
      "[1",
      "[1,]",
      "[,1]",
      "[1 2]",
      "[1:2]",
      "{",
      '{"x"}',
      '{"x":}',
      '{"x":1,}',
      "{x:1}",
      '{"x" 1}',
      '{"x":1 "y":2}',
      "//x\n1",
      "/*x*/1",
      "1//x",
      "\ufeff{}",
      "\u00a0{}",
      '"unterminated',
      '"trailing\\',
      '"\\x41"',
      '"\\u12"',
      '"\\uGGGG"',
      '"newline\n"',
      '"\u0000"',
    ])
      expect(() => parseStrictJson(text)).toThrow(StrictJsonError);
  });

  test("refuses numbers whose decimal meaning changes when parsed", () => {
    for (const number of [
      "9007199254740993",
      "0.99999999999999999",
      "100.000000000000001",
      "0.051405071967100757",
      "1e-999",
      "-1e-999",
    ]) {
      expect(() => parseStrictJson(number)).toThrow(
        "must not lose decimal precision",
      );
    }
    expect(() => parseStrictJson('{"limit":9007199254740993}')).toThrow(
      StrictJsonError,
    );
  });

  test("a response number reader sees the original spelling without bypassing JSON validation", () => {
    const seen: string[] = [];
    const options = {
      number: (source: string, value: number) => {
        seen.push(source);
        return value;
      },
    };
    const body = '{"ctr":0.051405071967100757}';
    expect(parseStrictJson(body, options)).toEqual(JSON.parse(body));
    expect(seen).toEqual(["0.051405071967100757"]);
    for (const text of [
      '{"x":1e999}',
      '{"x":1,"x":2}',
      '{"__proto__":0}',
      '{"x":01}',
      '{"x":0.1} trailing',
    ])
      expect(() => parseStrictJson(text, options)).toThrow(StrictJsonError);
    expect(
      parseStrictJson("0.99999999999999999", {
        number: () => "[redacted]",
      }),
    ).toBe("[redacted]");
  });

  test("errors carry an escaped pointer and offset but never quote request values", () => {
    try {
      parseStrictJson('{"a/b~c":[{"limit":1,"limit":"sk-private"}]}');
      throw new Error("Expected rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(StrictJsonError);
      const failure = error as StrictJsonError;
      expect(failure.at).toBe("/a~1b~0c/0/limit");
      expect(failure.offset).toBeGreaterThan(0);
      expect(failure.message).not.toContain("sk-private");
    }
  });

  test("round-trips arbitrary finite well-formed JSON trees without data loss", () => {
    const safeKey = fc
      .string({ maxLength: 16 })
      .filter((key) => key !== "__proto__" && key.isWellFormed());
    const safeJson = fc.letrec((tie) => ({
      tree: fc.oneof(
        { depthSize: "small", withCrossShrink: true },
        fc.constant(null),
        fc.boolean(),
        fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }),
        fc
          .double({ noNaN: true, noDefaultInfinity: true })
          .map((n) => (Object.is(n, -0) ? 0 : n)),
        fc.string({ maxLength: 32 }).filter((s) => s.isWellFormed()),
        fc.array(tie("tree"), { maxLength: 5 }),
        fc.dictionary(safeKey, tie("tree"), { maxKeys: 5 }),
      ),
    })).tree;

    fc.assert(
      fc.property(safeJson, (value) => {
        expect(parseStrictJson(JSON.stringify(value))).toEqual(value);
      }),
    );
  });

  test("rejects duplicate keys and __proto__ at any depth without leaking secret values in errors", () => {
    const safeKey = fc
      .stringMatching(/^[a-zA-Z0-9_-]{1,12}$/)
      .filter((key) => key !== "__proto__");
    const secretValue = fc.stringMatching(/^sk-[A-Za-z0-9]{12,24}$/);

    fc.assert(
      fc.property(safeKey, secretValue, (key, secret) => {
        const duplicate = `{"outer":{${JSON.stringify(key)}:1,${JSON.stringify(key)}:${JSON.stringify(secret)}}}`;
        try {
          parseStrictJson(duplicate);
          throw new Error("Expected duplicate key rejection");
        } catch (error) {
          expect(error).toBeInstanceOf(StrictJsonError);
          expect((error as StrictJsonError).message).toContain(
            "must not repeat a JSON key",
          );
          expect((error as StrictJsonError).message).not.toContain(secret);
        }

        const proto = `{"outer":[{"__proto__":${JSON.stringify(secret)}}]}`;
        try {
          parseStrictJson(proto);
          throw new Error("Expected __proto__ rejection");
        } catch (error) {
          expect(error).toBeInstanceOf(StrictJsonError);
          expect((error as StrictJsonError).message).toContain(
            "must not use __proto__ as a key",
          );
          expect((error as StrictJsonError).message).not.toContain(secret);
        }
      }),
    );
  });
});
