import {
  dereference,
  format,
  type OutputUnit,
  type Schema,
  Validator,
} from "@cfworker/json-schema";
import type { Json, JsonSchema } from "../definition/definition";
import { cloneJson, type InputFieldError, type InputWarning } from "./input";

// The built-in "url" format rejects loopback hosts; "uri" rejects URL templates.
format["duang-http-url"] = (value) =>
  /^https?:\/\/[^/?#]/i.test(value) &&
  !/[\s\\]/u.test(value) &&
  URL.canParse(value);

/** Runtime half of schema handling. Definition-time checks live in schema-check.ts and are not loaded here. */
export interface SchemaValidator {
  readonly validator: Validator;
  readonly schema: Schema;
  readonly lookup: Record<string, Schema | boolean>;
}
const validators = new WeakMap<object, SchemaValidator>();

/** Built on first use and cached, so loading a catalog does no schema work. */
export function schemaValidator(
  schema: Exclude<JsonSchema, boolean>,
): SchemaValidator {
  const cached = validators.get(schema);
  if (cached) return cached;
  // cfworker annotates schemas while dereferencing; never give it catalog-owned frozen objects.
  const owned = cloneJson(schema) as Schema;
  const lookup = dereference(owned);
  const built = {
    schema: owned,
    lookup,
    validator: new Validator(owned, "2020-12", false),
  };
  validators.set(schema, built);
  return built;
}

// Wrappers whose children carry the actual location and reason.
const summaries = new Set([
  "$ref",
  "properties",
  "patternProperties",
  "additionalProperties",
  "unevaluatedProperties",
  "propertyNames",
  "dependentSchemas",
  "items",
  "prefixItems",
]);
const alternatives = new Set(["anyOf", "oneOf"]);

export function warningCode(keyword: string): InputWarning["code"] | undefined {
  if (summaries.has(keyword) || keyword === "allOf") return undefined;
  switch (keyword) {
    case "required":
    case "dependentRequired":
      return "missing_required";
    case "type":
      return "invalid_type";
    case "enum":
      return "invalid_enum";
    case "pattern":
    case "format":
      return "invalid_format";
    case "minimum":
    case "maximum":
    case "exclusiveMinimum":
    case "exclusiveMaximum":
    case "minLength":
    case "maxLength":
    case "minItems":
    case "maxItems":
    case "minProperties":
    case "maxProperties":
      return "out_of_range";
    default:
      return "schema_mismatch";
  }
}

function under(parent: OutputUnit, child: OutputUnit): boolean {
  return (
    child.keywordLocation.startsWith(`${parent.keywordLocation}/`) &&
    (child.instanceLocation === parent.instanceLocation ||
      child.instanceLocation.startsWith(`${parent.instanceLocation}/`))
  );
}

export function schemaProblems(
  compiled: SchemaValidator,
  value: unknown,
): InputFieldError[] {
  const { valid, errors } = compiled.validator.validate(value);
  if (valid && errors.length === 0) return [];
  const candidates = errors.filter((error) => !summaries.has(error.keyword));
  const wrappers = candidates.filter((error) =>
    alternatives.has(error.keyword),
  );
  const insideWrapper = (error: OutputUnit) =>
    wrappers.some((wrapper) => wrapper !== error && under(wrapper, error));
  const fields: InputFieldError[] = [];
  for (const error of candidates) {
    if (insideWrapper(error)) continue;
    if (alternatives.has(error.keyword)) {
      fields.push(alternativesProblem(error, candidates));
    } else if (
      error.keyword === "false" ||
      !candidates.some((other) => other !== error && under(error, other))
    ) {
      fields.push(...fieldErrors(compiled, value, error));
    }
  }
  if (!valid && fields.length === 0) {
    throw new Error("Schema validation failed without field diagnostics");
  }
  return fields.filter(
    (field, index) =>
      fields.findIndex(
        (other) => other.at === field.at && other.problem === field.problem,
      ) === index,
  );
}

/** One entry per failed alternative group, so branch reasons are not read as simultaneous requirements. */
function alternativesProblem(
  wrapper: OutputUnit,
  candidates: readonly OutputUnit[],
): InputFieldError {
  const branches = new Map<string, string[]>();
  for (const error of candidates) {
    if (!under(wrapper, error)) continue;
    if (candidates.some((other) => other !== error && under(error, other)))
      continue;
    const branch =
      error.keywordLocation
        .slice(wrapper.keywordLocation.length + 1)
        .split("/")[0] ?? "";
    const relative = error.instanceLocation.slice(
      wrapper.instanceLocation.length,
    );
    branches.set(branch, [
      ...(branches.get(branch) ?? []),
      `${relative === "" ? "" : `${relative}: `}${error.error}`,
    ]);
  }
  const detail = [...branches]
    .map(([branch, problems]) => `[${branch}] ${problems.join(" ")}`)
    .join(" ");
  return {
    at: wrapper.instanceLocation.slice(1),
    problem: detail === "" ? wrapper.error : `${wrapper.error} ${detail}`,
  };
}

function fieldErrors(
  compiled: SchemaValidator,
  input: unknown,
  error: OutputUnit,
): InputFieldError[] {
  const at = error.instanceLocation.slice(1);
  // Use the keyword name: cfworker spells dependentRequired's location as "dependantRequired".
  const parentLocation = error.keywordLocation.slice(
    0,
    error.keywordLocation.lastIndexOf("/"),
  );
  const keyword = schemaValue(
    compiled,
    parentLocation + escapePointer(error.keyword),
  );
  const instance = atPointer(input, at);
  const required =
    error.keyword === "required"
      ? keyword
      : error.keyword === "dependentRequired" &&
          keyword !== null &&
          typeof keyword === "object"
        ? Object.entries(keyword)
            .filter(
              ([key]) =>
                instance !== null &&
                typeof instance === "object" &&
                Object.hasOwn(instance, key),
            )
            .flatMap(([, keys]) => keys)
        : undefined;
  if (Array.isArray(required)) {
    return required
      .filter(
        (key): key is string =>
          typeof key === "string" &&
          typeof instance === "object" &&
          instance !== null &&
          !Object.hasOwn(instance, key),
      )
      .map((key) => ({ at: at + escapePointer(key), problem: "is required" }));
  }
  return [
    {
      at,
      problem:
        error.keyword === "false"
          ? "is not allowed by the schema"
          : error.error,
      ...(error.keyword === "enum" && Array.isArray(keyword)
        ? { allowedValues: cloneJson(keyword) as Json[] }
        : {}),
    },
  ];
}

function schemaValue(compiled: SchemaValidator, location: string): unknown {
  let value: unknown = compiled.schema;
  for (const key of pointerParts(location.slice(1))) {
    if (
      key === "$ref" &&
      value !== null &&
      typeof value === "object" &&
      "__absolute_ref__" in value
    ) {
      const reference = value.__absolute_ref__;
      value =
        typeof reference === "string" ? compiled.lookup[reference] : undefined;
    } else {
      value = property(value, key);
    }
  }
  return value;
}
function atPointer(value: unknown, pointer: string): unknown {
  return pointerParts(pointer).reduce(property, value);
}
function pointerParts(pointer: string): string[] {
  return pointer === ""
    ? []
    : pointer
        .slice(1)
        .split("/")
        .map((key) => key.replaceAll("~1", "/").replaceAll("~0", "~"));
}
function property(value: unknown, key: string): unknown {
  return value !== null &&
    typeof value === "object" &&
    Object.hasOwn(value, key)
    ? (value as Record<string, unknown>)[key]
    : undefined;
}
function escapePointer(key: string): string {
  return `/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`;
}
