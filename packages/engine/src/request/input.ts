import type { Fields, Input, Json, Operation } from "../definition/definition";
import { schemaProblems, schemaValidator } from "./schema";

export interface InputFieldError {
  readonly at: string;
  readonly problem: string;
  readonly allowedValues?: readonly Json[];
}
export interface InvalidInput {
  readonly kind: "invalid_input";
  readonly fields: readonly InputFieldError[];
}
export type InputValidation =
  | InvalidInput
  | { readonly kind: "valid"; readonly input: Input };

/**
 * Checks an operation's input against its schema, and gives it as rules read it: with every part,
 * headers by their lower-case names, and the operation's fixed query parameters in the query. A
 * fixed parameter given another value would ask for another operation, so it is refused.
 */
export function validateInput(
  operation: Operation,
  value: unknown,
): InputValidation {
  const invalidJson = jsonProblem(value);
  if (invalidJson) return { kind: "invalid_input", fields: [invalidJson] };
  if (!isObject(value))
    return {
      kind: "invalid_input",
      fields: [{ at: "", problem: "must be an object" }],
    };
  const given = cloneJson(value) as Record<string, Json>;
  if (isObject(given.headers)) {
    const headers: Record<string, Json> = {};
    for (const [name, header] of Object.entries(given.headers)) {
      const lower = name.toLowerCase();
      if (Object.hasOwn(headers, lower))
        return {
          kind: "invalid_input",
          fields: [
            {
              at: `/headers${pointer(name)}`,
              problem: "must not repeat a header name",
            },
          ],
        };
      headers[lower] = header;
    }
    given.headers = headers;
  }
  // A part the schema does not describe at all is sent as written, as a parameter it does not
  // describe within a part is; the path is the address's, and has only what the schema names.
  const described = operation.input.properties;
  const undescribed: Record<string, Json> = {};
  for (const part of ["query", "headers", "body"])
    if (Object.hasOwn(given, part) && !Object.hasOwn(described, part)) {
      undescribed[part] = given[part] as Json;
      delete given[part];
    }
  const fields = schemaProblems(schemaValidator(operation.input), given);
  if (fields.length > 0) return { kind: "invalid_input", fields };
  Object.assign(given, undescribed);
  for (const part of ["query", "headers"])
    if (
      given[part] !== undefined &&
      (given[part] === null ||
        typeof given[part] !== "object" ||
        Array.isArray(given[part]))
    )
      fields.push({ at: `/${part}`, problem: "must be an object" });
  if (fields.length > 0) return { kind: "invalid_input", fields };
  const fixed = operation.request.query ?? {};
  const query = (given.query ?? {}) as Fields;
  for (const [name, set] of Object.entries(fixed))
    if (Object.hasOwn(query, name) && query[name] !== set)
      fields.push({
        at: `/query${pointer(name)}`,
        problem: `must be ${JSON.stringify(set)}, or left out`,
      });
  const sent = (given.headers ?? {}) as Fields;
  for (const [name, set] of Object.entries(operation.request.headers))
    if (Object.hasOwn(sent, name) && sent[name] !== set)
      fields.push({
        at: `/headers${pointer(name)}`,
        problem: `must be ${JSON.stringify(set)}, or left out`,
      });
  if (fields.length > 0) return { kind: "invalid_input", fields };
  return {
    kind: "valid",
    input: {
      path: (given.path ?? {}) as Fields,
      query: { ...fixed, ...query },
      headers: (given.headers ?? {}) as Fields,
      ...(given.body === undefined ? {} : { body: given.body }),
    },
  };
}

/** Headers that say how a body is written or read, which a call may give without the operation naming them. */
const FRAMING_HEADERS = new Set(["accept", "content-type"]);

/**
 * The query and header parameters, and the top-level body fields, of an input that the operation's
 * schema does not name. They are sent as written, which suits a caller's own account; a call paid
 * from the deployment's account is priced from what the schema names, so one that the provider may
 * read as asking for more is refused there. A body whose schema names no fields, such as a `$ref`,
 * is taken as it is.
 */
export function undescribedParameters(
  operation: Operation,
  input: Input,
): InputFieldError[] {
  const problem =
    "is not a parameter of the operation, which a call paid from the deployment's account takes only as described";
  const propertiesOf = (part: string): Record<string, unknown> | undefined => {
    const described = operation.input.properties[part];
    return described !== null &&
      typeof described === "object" &&
      typeof described.properties === "object" &&
      described.properties !== null
      ? (described.properties as Record<string, unknown>)
      : undefined;
  };
  const found = (["query", "headers"] as const).flatMap((part) =>
    Object.keys(input[part])
      .filter(
        (name) =>
          !Object.hasOwn(propertiesOf(part) ?? {}, name) &&
          !Object.hasOwn(operation.request.query ?? {}, name) &&
          !(part === "headers" && FRAMING_HEADERS.has(name)),
      )
      .map((name) => ({ at: `/${part}${pointer(name)}`, problem })),
  );
  const { body } = input;
  if (body === undefined) return found;
  if (!Object.hasOwn(operation.input.properties, "body"))
    return [...found, { at: "/body", problem }];
  const fields = propertiesOf("body");
  if (fields !== undefined && isObject(body))
    found.push(
      ...Object.keys(body)
        .filter((name) => !Object.hasOwn(fields, name))
        .map((name) => ({ at: `/body${pointer(name)}`, problem })),
    );
  return found;
}

function isObject(value: unknown): value is Record<string, Json> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function pointer(part: string): string {
  return part.includes("~") || part.includes("/")
    ? `/${part.replaceAll("~", "~0").replaceAll("/", "~1")}`
    : `/${part}`;
}

/** Deep-clones an acyclic plain JSON value (already checked by `jsonProblem` or from a catalog). */
export function cloneJson<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    const out = new Array<unknown>(value.length);
    for (let i = 0; i < value.length; i++) out[i] = cloneJson(value[i]);
    return out as T;
  }
  const out: Record<string, unknown> = {};
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue;
    const cloned = cloneJson((value as Record<string, unknown>)[key]);
    if (key === "__proto__") {
      Object.defineProperty(out, key, {
        value: cloned,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    } else {
      out[key] = cloned;
    }
  }
  return out as T;
}

/** Deeper nesting is rejected rather than risking stack exhaustion in recursive validation. */
export const MAX_JSON_DEPTH = 100;

/** Reject lossy JSON serialization, cycles, excessive nesting and executable properties before cloning or validating. */
export function jsonProblem(
  value: unknown,
  at = "",
  ancestors?: Set<object>,
  depth = 0,
): InputFieldError | undefined {
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return undefined;
  if (typeof value === "number")
    return Number.isFinite(value)
      ? undefined
      : { at, problem: "must be a JSON value" };
  if (typeof value !== "object") return { at, problem: "must be a JSON value" };
  const isArray = Array.isArray(value);
  if (!isArray) {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return { at, problem: "must be a JSON value" };
    }
  }
  if (depth >= MAX_JSON_DEPTH)
    return {
      at,
      problem: `must not be nested more than ${MAX_JSON_DEPTH} levels deep`,
    };
  const seen = ancestors ?? new Set<object>();
  if (seen.has(value)) return { at, problem: "must not contain a cycle" };
  if (Object.getOwnPropertySymbols(value).length > 0)
    return { at, problem: "must not contain symbol keys" };
  seen.add(value);
  const names = Object.getOwnPropertyNames(value);
  for (let i = 0; i < names.length; i++) {
    const key = names[i] as string;
    if (isArray && key === "length") continue;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (
      descriptor === undefined ||
      !descriptor.enumerable ||
      descriptor.get ||
      descriptor.set
    ) {
      seen.delete(value);
      return {
        at: at + pointer(key),
        problem: "must contain only enumerable JSON data properties",
      };
    }
    const child = descriptor.value;
    const childType = typeof child;
    if (child !== null && childType === "object") {
      const problem = jsonProblem(child, at + pointer(key), seen, depth + 1);
      if (problem) {
        seen.delete(value);
        return problem;
      }
    } else if (
      child !== null &&
      childType !== "string" &&
      childType !== "boolean" &&
      !(childType === "number" && Number.isFinite(child))
    ) {
      seen.delete(value);
      return { at: at + pointer(key), problem: "must be a JSON value" };
    }
  }
  if (isArray) {
    const len = value.length;
    if (names.length !== len + 1) {
      seen.delete(value);
      return { at, problem: "must not contain sparse or extended arrays" };
    }
    for (let i = 0; i < len; i++) {
      if (!Object.hasOwn(value, i)) {
        seen.delete(value);
        return { at, problem: "must not contain sparse or extended arrays" };
      }
    }
  }
  seen.delete(value);
  return undefined;
}
