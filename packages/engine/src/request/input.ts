import {
  deepCompareStrict,
  type OutputUnit,
  type Schema,
  validate,
} from "@cfworker/json-schema";
import type { Fields, Input, Json, Operation } from "../definition/definition";
import {
  type SchemaValidator,
  schemaProblems,
  schemaValidator,
  warningCode,
} from "./schema";

export interface InputFieldError {
  readonly at: string;
  readonly problem: string;
  readonly allowedValues?: readonly Json[];
}
export interface InvalidInput {
  readonly kind: "invalid_input";
  readonly fields: readonly InputFieldError[];
}
export interface InputWarning {
  readonly code:
    | "unknown_parameter"
    | "invalid_enum"
    | "out_of_range"
    | "invalid_type"
    | "invalid_format"
    | "missing_required"
    | "schema_mismatch";
  readonly at: string;
}
export type InputValidation =
  | InvalidInput
  | {
      readonly kind: "valid";
      readonly input: Input;
      readonly schemaMismatch?: true;
      readonly warnings?: readonly InputWarning[];
    };

/**
 * Checks an operation's input against its schema, and gives it as rules read it: with every part,
 * headers by their lower-case names, and the operation's fixed query parameters in the query. A
 * fixed parameter given another value would ask for another operation, so it is refused.
 */
export function validateInput(
  operation: Operation,
  value: unknown,
  schema: "strict" | "advisory" = "strict",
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
    const headers: Record<string, Json> = Object.create(null);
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
  // Only a provider's business schema is advisory. Never retain its errors (which may
  // contain caller data) or let it waive JSON, framing or fixed-parameter checks.
  const fields: InputFieldError[] = [];
  let schemaMismatch = false;
  let errors: readonly OutputUnit[] = [];
  if (schema === "strict") {
    const problems = schemaProblems(schemaValidator(operation.input), given);
    if (problems.length > 0) return { kind: "invalid_input", fields: problems };
  } else {
    try {
      const result = schemaValidator(operation.input).validator.validate(given);
      schemaMismatch = !result.valid;
      if (schemaMismatch) errors = result.errors;
    } catch {
      schemaMismatch = true;
    }
  }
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
  const input: Input = {
    path: (given.path ?? {}) as Fields,
    query: { ...fixed, ...query },
    headers: sent,
    ...(given.body === undefined ? {} : { body: given.body }),
  };
  if (schemaMismatch) {
    const fixedProblems = parameterProblems(operation, input, "byok");
    if (fixedProblems.length > 0)
      return { kind: "invalid_input", fields: fixedProblems };
  }
  if (schema === "advisory") {
    const warnings = inputWarnings(operation, given, errors);
    if (schemaMismatch && !warnings.length)
      warnings.push({ code: "schema_mismatch", at: "" });
    return {
      kind: "valid",
      input,
      ...(schemaMismatch ? { schemaMismatch: true as const } : {}),
      ...(warnings.length ? { warnings } : {}),
    };
  }
  return { kind: "valid", input };
}

/** Headers that say how a body is written or read, which a call may give without the operation naming them. */
const FRAMING_HEADERS = new Set(["accept", "content-type"]);

/** Paid requests must name only known parameters, including inside arrays and local refs.
 * Open maps and unresolved schema alternatives do not prove a cost bound. */
export function undescribedParameters(
  operation: Operation,
  input: Input,
): InputFieldError[] {
  return parameterProblems(operation, input, "billed");
}

// The root already passed strict validation for a paid call. An alternative
// that didn't match must not authorize extra fields in the one that did.
function applicable(
  { lookup }: SchemaValidator,
  alternatives: boolean,
  value: Json,
  schemas: readonly (Schema | boolean)[],
): Schema[] {
  const active = new Set<Schema>();
  const add = (one: Schema | boolean | undefined) => {
    if (typeof one !== "object" || active.has(one)) return;
    active.add(one);
    if (one.__absolute_ref__) add(lookup[one.__absolute_ref__]);
    for (const part of one.allOf ?? []) add(part);
    if (alternatives)
      for (const group of [one.oneOf, one.anyOf])
        for (const branch of group ?? [])
          if (validate(value, branch, "2020-12", lookup).valid) add(branch);
  };
  for (const one of schemas) add(one);
  return [...active];
}

const WARNING_LIMIT = 16;

// Only use validator locations to look up failures. Build every public pointer from
// declared properties and actual array positions, never from diagnostic text or map keys.
function inputWarnings(
  operation: Operation,
  given: Record<string, Json>,
  errors: readonly OutputUnit[],
): InputWarning[] {
  const compiled = schemaValidator(operation.input);
  const failures = new Map<string, Set<string>>();
  for (const { keyword, instanceLocation } of errors) {
    const keys = failures.get(instanceLocation);
    if (keys) keys.add(keyword);
    else failures.set(instanceLocation, new Set([keyword]));
  }
  function implicit(at: string, name: string): boolean {
    return (
      (at === "/headers" && FRAMING_HEADERS.has(name)) ||
      (at === "/query" && Object.hasOwn(operation.request.query ?? {}, name))
    );
  }
  const warnings: InputWarning[] = [];
  function warn(code: InputWarning["code"], at: string) {
    if (
      warnings.length < WARNING_LIMIT &&
      !warnings.some((w) => w.code === code && w.at === at)
    )
      warnings.push({ code, at });
  }
  function visit(
    value: Json,
    schemas: readonly (Schema | boolean)[],
    at: string,
  ): void {
    const keys = failures.get(`#${at}`);
    if (keys?.has("oneOf") || keys?.has("anyOf")) {
      warn("schema_mismatch", at);
      return;
    }
    const specs = applicable(compiled, true, value, schemas);
    function properties(name: string) {
      return specs.flatMap((spec) =>
        spec.properties && Object.hasOwn(spec.properties, name)
          ? [spec.properties[name] as Schema | boolean]
          : [],
      );
    }
    for (const key of keys ?? []) {
      const code = warningCode(key);
      if (!code) continue;
      if (code !== "missing_required" || !isObject(value)) {
        warn(code, at);
        continue;
      }
      for (const spec of specs) {
        const required =
          key === "required"
            ? (spec.required ?? [])
            : Object.entries(spec.dependentRequired ?? {}).flatMap(
                ([name, names]) => (Object.hasOwn(value, name) ? names : []),
              );
        for (const name of required)
          if (!Object.hasOwn(value, name))
            warn(code, properties(name).length ? at + pointer(name) : at);
      }
    }
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        if (warnings.length >= WARNING_LIMIT) return;
        const items = specs.flatMap(
          (spec) => spec.prefixItems?.[index] ?? spec.items ?? [],
        );
        if (items.length) visit(item, items, `${at}/${index}`);
      }
    } else if (isObject(value)) {
      for (const [name, child] of Object.entries(value)) {
        if (warnings.length >= WARNING_LIMIT) return;
        const children = properties(name);
        if (children.length) visit(child, children, at + pointer(name));
        else if (
          specs.some(
            (spec) =>
              typeof spec.additionalProperties === "object" ||
              Object.keys(spec.patternProperties ?? {}).some((pattern) =>
                new RegExp(pattern, "u").test(name),
              ),
          )
        ) {
          // Map keys are data. Report value failures only at the declared parent.
          for (const key of failures.get(`#${at}${pointer(name)}`) ?? []) {
            const code = warningCode(key);
            if (code) warn(code, at);
          }
        } else if (
          at === "" &&
          (name === "headers" || name === "query") &&
          isObject(child)
        ) {
          if (Object.keys(child).some((key) => !implicit(`/${name}`, key)))
            warn("unknown_parameter", `/${name}`);
        } else if (!implicit(at, name))
          warn(
            "unknown_parameter",
            at === "" && name === "body" ? "/body" : at,
          );
      }
    }
  }
  // Matching an alternative may itself fail. Diagnostics must not block dispatch.
  try {
    visit(given, [compiled.schema], "");
  } catch {
    warn("schema_mismatch", "");
  }
  return warnings;
}

// Direct constants can distinguish operations or switch on side effects (e.g. a webhook).
// They remain fixed even when a caller pays. Alternatives inside enums/unions are business data.
function parameterProblems(
  operation: Operation,
  input: Input,
  policy: "billed" | "byok",
): InputFieldError[] {
  const found: InputFieldError[] = [];
  const problem =
    "is not a parameter of the operation, which a call paid from the deployment's account takes only as described";
  const compiled = schemaValidator(operation.input);
  const { schema } = compiled;
  const visit = (
    value: Json,
    schemas: readonly (Schema | boolean)[],
    path: string,
  ): void => {
    const specs = applicable(compiled, policy === "billed", value, schemas);
    if (policy === "byok")
      for (const spec of specs) {
        if (spec.const !== undefined && !deepCompareStrict(value, spec.const))
          found.push({
            at: path,
            problem: "must match the operation's fixed parameter",
          });
        for (const key of spec.required ?? []) {
          const child = spec.properties?.[key];
          if (
            typeof child === "object" &&
            child.const !== undefined &&
            (!isObject(value) || !Object.hasOwn(value, key))
          )
            found.push({
              at: path + pointer(key),
              problem: "is a required fixed parameter",
            });
        }
      }
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        const items = specs.flatMap(
          (spec) => spec.prefixItems?.[index] ?? spec.items ?? [],
        );
        visit(item, items, `${path}/${index}`);
      }
      return;
    }
    if (!isObject(value)) return;
    for (const [name, child] of Object.entries(value)) {
      if (
        policy === "billed" &&
        path === "/headers" &&
        FRAMING_HEADERS.has(name)
      )
        continue;
      if (
        path === "/query" &&
        Object.hasOwn(operation.request.query ?? {}, name)
      )
        continue;
      const properties = specs.flatMap((spec) =>
        spec.properties && Object.hasOwn(spec.properties, name)
          ? [spec.properties[name] as Schema | boolean]
          : [],
      );
      const location = path + pointer(name);
      if (properties.length > 0) {
        if (
          policy === "billed" &&
          path === "/body" &&
          operation.costIndependentBodyFields?.includes(name)
        )
          continue;
        visit(child, properties, location);
      } else if (policy === "billed") found.push({ at: location, problem });
    }
  };
  for (const part of ["path", "query", "headers", "body"] as const) {
    const value = input[part];
    const spec = schema.properties?.[part];
    if (value === undefined) {
      if (
        policy === "byok" &&
        schema.required?.includes(part) &&
        spec !== undefined
      )
        visit(null, [spec], `/${part}`);
      continue;
    }
    if (part === "body" && spec === undefined && policy === "billed")
      found.push({ at: "/body", problem });
    else visit(value, [spec ?? true], `/${part}`);
  }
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
