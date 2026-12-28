import type { Json } from "../definition/definition";
import type { InvalidInput } from "../request/input";
import type { PreparedBody } from "../request/request";
import { parseStrictJson, StrictJsonError } from "../request/strict-json";

export class NativeInputError extends Error {
  constructor(
    readonly at: string,
    problem: string,
  ) {
    super(problem);
  }
  invalid(): InvalidInput {
    return {
      kind: "invalid_input",
      fields: [{ at: this.at, problem: this.message }],
    };
  }
}

export function object(value: unknown): value is Record<string, Json> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** URLSearchParams replaces invalid UTF-8 and escapes; pricing must not silently repair them. */
export function pairs(text: string, at: string): Map<string, string[]> {
  const result = new Map<string, string[]>();
  if (text === "") return result;
  for (const pair of text.split("&")) {
    const equals = pair.indexOf("=");
    const rawName = equals < 0 ? pair : pair.slice(0, equals);
    const rawValue = equals < 0 ? "" : pair.slice(equals + 1);
    let name: string;
    let value: string;
    try {
      name = decodeURIComponent(rawName.replaceAll("+", " "));
      value = decodeURIComponent(rawValue.replaceAll("+", " "));
    } catch {
      throw new NativeInputError(
        at,
        "must use valid percent encoding and UTF-8",
      );
    }
    if (name === "" || !name.isWellFormed() || !value.isWellFormed())
      throw new NativeInputError(
        at,
        "must contain named, well-formed parameters",
      );
    const values = result.get(name);
    if (values) values.push(value);
    else result.set(name, [value]);
  }
  return result;
}

export function json(text: string, at: string): Json {
  try {
    return parseStrictJson(text);
  } catch (error) {
    if (!(error instanceof StrictJsonError)) throw error;
    throw new NativeInputError(at + error.at, error.message);
  }
}

export function mediaType(
  headers: Readonly<Record<string, string>>,
): string | undefined {
  return headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase();
}

export function isJsonType(type: string | undefined): boolean {
  return (
    type === "application/json" ||
    /^application\/[a-z0-9!#$&^_.+-]+\+json$/.test(type ?? "")
  );
}

export function bodyText(body: PreparedBody): string {
  if (body.kind === "text") return body.value;
  if (body.kind === "bytes") {
    try {
      // Preserve a BOM so the strict parser, not the decoder, decides whether it is valid.
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        body.value,
      );
    } catch {
      throw new NativeInputError(
        "/bodyBase64",
        "must contain UTF-8 for this operation",
      );
    }
  }
  throw new NativeInputError("/body", "must be encoded as text");
}
