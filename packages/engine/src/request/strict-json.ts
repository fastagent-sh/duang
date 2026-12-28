import type { Json } from "../definition/definition";
import { MAX_JSON_DEPTH, pointer } from "./input";

export class StrictJsonError extends Error {
  constructor(
    readonly at: string,
    readonly offset: number,
    problem: string,
  ) {
    super(problem);
    this.name = "StrictJsonError";
  }
}

/** Parse before information such as duplicate keys is lost; errors never quote request values.
 * Request numbers must preserve their decimal meaning. A response reader can instead handle
 * finite numbers itself, including redacting their original spelling before IEEE-754 rounding.
 */
export function parseStrictJson(
  text: string,
  options: { readonly number?: (source: string, value: number) => Json } = {},
): Json {
  let offset = 0;
  const fail = (at: string, problem = "must be valid JSON"): never => {
    throw new StrictJsonError(at, offset, problem);
  };
  const whitespace = () => {
    while (/[\x20\t\r\n]/.test(text[offset] ?? "")) offset++;
  };
  const string = (at: string): string => {
    const start = offset++;
    while (offset < text.length) {
      const char = text[offset++];
      if (char === "\\") offset++;
      else if (char === '"') {
        let value: string;
        try {
          value = JSON.parse(text.slice(start, offset)) as string;
        } catch {
          return fail(at);
        }
        if (!value.isWellFormed())
          return fail(at, "must not contain an unpaired surrogate");
        return value;
      }
    }
    return fail(at);
  };
  const value = (at: string, depth: number): Json => {
    whitespace();
    const char = text[offset];
    if (char === '"') return string(at);
    if (char === "{" || char === "[") {
      if (depth >= MAX_JSON_DEPTH)
        return fail(
          at,
          `must not be nested more than ${MAX_JSON_DEPTH} levels deep`,
        );
      offset++;
      whitespace();
      if (char === "[") {
        const out: Json[] = [];
        if (text[offset] !== "]") {
          while (true) {
            out.push(value(at + pointer(String(out.length)), depth + 1));
            whitespace();
            if (text[offset] !== ",") break;
            offset++;
          }
        }
        if (text[offset++] !== "]") return fail(at);
        return out;
      }
      const out: Record<string, Json> = {};
      if (text[offset] !== "}") {
        while (true) {
          whitespace();
          if (text[offset] !== '"') return fail(at);
          const key = string(at);
          const location = at + pointer(key);
          if (key === "__proto__")
            return fail(location, "must not use __proto__ as a key");
          if (Object.hasOwn(out, key))
            return fail(location, "must not repeat a JSON key");
          whitespace();
          if (text[offset++] !== ":") return fail(location);
          Object.defineProperty(out, key, {
            value: value(location, depth + 1),
            enumerable: true,
            writable: true,
            configurable: true,
          });
          whitespace();
          if (text[offset] !== ",") break;
          offset++;
        }
      }
      if (text[offset++] !== "}") return fail(at);
      return out;
    }
    for (const [literal, result] of [
      ["true", true],
      ["false", false],
      ["null", null],
    ] as const) {
      if (text.startsWith(literal, offset)) {
        offset += literal.length;
        return result;
      }
    }
    const number = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(
      text.slice(offset),
    )?.[0];
    if (number === undefined) return fail(at);
    offset += number.length;
    const result = Number(number);
    if (!Number.isFinite(result))
      return fail(at, "must be a finite JSON number");
    if (options.number !== undefined) return options.number(number, result);
    // A supplier may parse decimal numbers without IEEE-754 rounding. Never price a different
    // decimal value than was sent (including underflow to zero).
    if (decimal(number) !== decimal(String(result)))
      return fail(at, "must not lose decimal precision");
    return result;
  };
  const result = value("", 0);
  whitespace();
  if (offset !== text.length) return fail("");
  return result;
}

function decimal(number: string): string {
  const [mantissa = "", exponent = "0"] = number.toLowerCase().split("e");
  const [integer = "", fraction = ""] = mantissa.replace(/^-/, "").split(".");
  const digits = (integer + fraction).replace(/^0+/, "").replace(/0+$/, "");
  if (digits === "") return "0";
  const trailing =
    (integer + fraction).length -
    (integer + fraction).replace(/0+$/, "").length;
  const scale = BigInt(exponent) - BigInt(fraction.length) + BigInt(trailing);
  return `${number.startsWith("-") ? "-" : ""}${digits}e${scale}`;
}
