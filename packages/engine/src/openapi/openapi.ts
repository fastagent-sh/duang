import { compileProvider } from "../compile/compile";
import {
  type Effect,
  type HttpMethod,
  type InputData,
  type InputSchema,
  isHeaderName,
  type Json,
  type JsonSchema,
  type OperationDefinition,
} from "../definition/definition";
import { routeShape } from "../definition/match";

/** Where a field of an imported operation's input goes: a parameter, or the whole JSON body. */
export type Place = "path" | "query" | "header" | "body";

/** What the items of a list are sent between, as one value, where the document says to. */
export type Separator = "," | " " | "|";

/**
 * An operation read from an OpenAPI document, kept as data: a team's definition carries no code.
 * Its input is the document's fields by name, each with where it goes, which `importedOperation`
 * makes the operation's input of.
 */
export interface ImportedOperation {
  readonly name: string;
  readonly method: HttpMethod;
  readonly path: string;
  readonly effect: Effect;
  readonly summary: string;
  readonly description: string;
  readonly deprecated?: true;
  readonly input: InputSchema;
  /** Where each field of the input goes. */
  readonly fields: Readonly<Record<string, Place>>;
  /**
   * The fields whose list is sent as one value, its items between this, as `ids=1,2`. Each other
   * list in a query is sent as the parameter once for each item, as `ids=1&ids=2`.
   */
  readonly joined?: Readonly<Record<string, Separator>>;
}

/** A path and method of the document that is not imported, and why. */
export interface Skipped {
  readonly method: string;
  readonly path: string;
  readonly reason: string;
}

export interface OpenApiImport {
  readonly operations: readonly ImportedOperation[];
  readonly skipped: readonly Skipped[];
}

/** The document cannot be imported at all. */
export class OpenApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpenApiError";
  }
}

/** The field that carries the JSON body, beside the parameters. */
export const BODY_FIELD = "body";

/** As many as a provider of the catalog has, and more than a person reads through. */
export const MAX_OPERATIONS = 500;

const METHODS = ["get", "put", "post", "delete", "options", "head", "patch"];
const SUMMARY_MAX = 140;
const DESCRIPTION_MAX = 1000;
const NAME_MAX = 100;
// OpenAPI says these header parameters are ignored: they are the request's own.
const IGNORED_HEADERS = new Set(["accept", "content-type", "authorization"]);

/**
 * The operations an OpenAPI 3.0 or 3.1 document describes, as data a team's provider can keep.
 *
 * Each parameter is a field of the input under its own name, and a JSON request body is the field
 * `body`. Addresses and credentials are the provider's, so `servers` and `security` are not read,
 * and neither are responses: a team's operation is judged by its status and returns what the
 * provider answered. An operation that cannot be sent as the document says is skipped with why,
 * rather than sent some other way. GET and HEAD are reads and the rest writes, except the POST
 * operations named in `read`.
 */
export function importOpenApi(
  document: unknown,
  options: { readonly read?: readonly string[] } = {},
): OpenApiImport {
  if (!isObject(document)) throw new OpenApiError("The document is an object");
  if (document.swagger !== undefined)
    throw new OpenApiError(
      "The document is Swagger 2.0; convert it to OpenAPI 3 first",
    );
  const version = document.openapi;
  if (typeof version !== "string" || !/^3\.[01]\.\d+/.test(version))
    throw new OpenApiError("The document is OpenAPI 3.0 or 3.1");
  const paths = document.paths ?? {};
  if (!isObject(paths)) throw new OpenApiError("paths is an object");
  const reader = new Reader(document, version.startsWith("3.0."));

  const read = new Set(options.read ?? []);
  const found: ImportedOperation[] = [];
  const skipped: Skipped[] = [];
  const taken = new Map<string, string>();
  const routes = new Map<string, string>();
  for (const [path, item] of Object.entries(paths)) {
    if (!isObject(item)) {
      skipped.push({ method: "*", path, reason: "The path is not an object" });
      continue;
    }
    if (item.$ref !== undefined) {
      skipped.push({
        method: "*",
        path,
        reason: "A path that refers to another is not read",
      });
      continue;
    }
    for (const [key, operation] of Object.entries(item)) {
      const method = key.toUpperCase();
      if (!METHODS.includes(key)) {
        if (key === "trace")
          skipped.push({ method, path, reason: "TRACE is not sent" });
        continue;
      }
      const skip = (reason: string) => skipped.push({ method, path, reason });
      if (found.length >= MAX_OPERATIONS) {
        skip(`A provider has at most ${MAX_OPERATIONS} operations`);
        continue;
      }
      let imported: Omit<ImportedOperation, "effect">;
      try {
        imported = reader.operation(
          path,
          method as HttpMethod,
          item,
          operation,
        );
      } catch (error) {
        if (!(error instanceof Skip)) throw error;
        skip(error.message);
        continue;
      }
      const earlier = taken.get(imported.name);
      if (earlier !== undefined) {
        skip(`Its name ${imported.name} is that of ${earlier}`);
        continue;
      }
      // Imported operations are told apart only by their routes, so a second on one is not.
      const route = `${method} ${routeShape(imported.path)}`;
      const sharing = routes.get(route);
      if (sharing !== undefined) {
        skip(`It has the route of ${sharing}`);
        continue;
      }
      const effect: Effect =
        method === "GET" || method === "HEAD" || read.has(imported.name)
          ? "read"
          : "write";
      const operationFound = { ...imported, effect };
      // Checked as an operation alone, so what is wrong with it is told of it.
      const problem = compiles([operationFound]);
      if (problem !== undefined) {
        skip(problem);
        continue;
      }
      taken.set(imported.name, `${method} ${path}`);
      routes.set(route, `${method} ${path}`);
      found.push(operationFound);
    }
  }
  for (const name of read) {
    const operation = found.find((one) => one.name === name);
    if (operation === undefined || operation.method !== "POST")
      throw new OpenApiError(
        `${name} is not a POST operation of the document, so it cannot be marked a read`,
      );
  }
  // Each compiles alone, no two share a name or a route, so together they make a provider.
  const problem = compiles(found);
  if (problem !== undefined)
    throw new Error(
      `The imported operations do not make a provider: ${problem}`,
    );
  return { operations: found, skipped };
}

/**
 * The operation an imported one is: each field of its input is a parameter where the document
 * said it goes, under the document's name, and the body is the `body` field. A list whose items
 * are sent as one value is described as that value.
 */
export function importedOperation(
  imported: ImportedOperation,
): OperationDefinition {
  const fields = Object.entries(imported.fields);
  const inputProps = imported.input.properties;
  let propCount = 0;
  for (const key in inputProps) {
    if (Object.hasOwn(inputProps, key)) propCount++;
  }
  if (
    fields.length !== propCount ||
    fields.some(([name]) => !Object.hasOwn(inputProps, name))
  )
    throw new Error(
      `The fields of ${imported.name} are those of its input, each with its place`,
    );
  const joined = imported.joined ?? {};
  for (const [name, separator] of Object.entries(joined))
    if (
      !SEPARATORS.includes(separator) ||
      imported.fields[name] === undefined ||
      imported.fields[name] === "body"
    )
      throw new Error(
        `The joined fields of ${imported.name} are parameters, each with a separator`,
      );
  return {
    name: imported.name,
    meta: {
      summary: imported.summary,
      description: imported.description,
      ...(imported.deprecated
        ? { notes: ["The provider marks this operation deprecated."] }
        : {}),
    },
    effect: imported.effect,
    ...(fields.length === 0 ? {} : { input: importedInput(imported) }),
    request: { method: imported.method, path: imported.path },
  };
}

const PARTS = { path: "path", query: "query", header: "headers" } as const;

/** The input schema of an imported operation, by where each field goes. */
function importedInput(imported: ImportedOperation): InputSchema {
  const required = new Set(
    (imported.input.required as readonly string[] | undefined) ?? [],
  );
  const parts: Record<
    string,
    { properties: Record<string, JsonSchema>; required: string[] }
  > = {};
  let body: JsonSchema | undefined;
  for (const [name, place] of Object.entries(imported.fields)) {
    const schema = imported.input.properties[name] as JsonSchema;
    if (place === "body") {
      body = schema;
      continue;
    }
    const part = PARTS[place];
    const key = place === "header" ? name.toLowerCase() : name;
    const separator = imported.joined?.[name];
    const given = parts[part] ?? { properties: {}, required: [] };
    parts[part] = given;
    given.properties[key] =
      separator === undefined ? schema : joinedSchema(schema, separator);
    if (required.has(name)) given.required.push(key);
  }
  const properties: Record<string, JsonSchema> = {};
  const needed: string[] = [];
  for (const part of ["path", "query", "headers"] as const) {
    const given = parts[part];
    if (given === undefined) continue;
    properties[part] = {
      type: "object",
      properties: given.properties,
      ...(given.required.length === 0 ? {} : { required: given.required }),
      ...(part === "path" ? { additionalProperties: false } : {}),
    };
    if (given.required.length > 0) needed.push(part);
  }
  if (body !== undefined) {
    properties.body = body;
    if (required.has(BODY_FIELD)) needed.push("body");
  }
  // The rest of the document's schema, such as `$defs`, stays at the top, where a `$ref` finds it.
  const {
    type: _,
    properties: __,
    required: ___,
    additionalProperties: ____,
    ...rest
  } = imported.input;
  return {
    ...rest,
    type: "object",
    properties,
    ...(needed.length === 0 ? {} : { required: needed }),
    additionalProperties: false,
  };
}

/** A list sent as one value, described as that value: its items between the separator. */
function joinedSchema(schema: JsonSchema, separator: Separator): JsonSchema {
  const given = typeof schema === "object" ? schema : {};
  const said =
    typeof given.description === "string" ? `${given.description} ` : "";
  return {
    type: "string",
    description: `${said}Several are one value, separated by \`${separator}\`.`,
  };
}

/** An input of the imported operation, from the fields of its document's form. */
export function importedExample(
  imported: ImportedOperation,
  fields: Readonly<Record<string, Json>>,
): InputData {
  const parts: Record<string, Record<string, Json>> = {};
  let body: Json | undefined;
  for (const [name, value] of Object.entries(fields)) {
    const place = imported.fields[name];
    if (place === undefined)
      throw new Error(`${imported.name} has no field ${name}`);
    if (place === "body") {
      body = value;
      continue;
    }
    const separator = imported.joined?.[name];
    const key = place === "header" ? name.toLowerCase() : name;
    const part = parts[PARTS[place]] ?? {};
    parts[PARTS[place]] = part;
    part[key] = separator === undefined ? value : joinList(value, separator);
  }
  return { ...parts, ...(body === undefined ? {} : { body }) };
}

const SEPARATORS: readonly string[] = [",", " ", "|"];

/**
 * A list of text, numbers and truth values as one value, its items between the separator. What is
 * not such a list is left as it is, for the request to refuse.
 */
function joinList(value: Json, separator: Separator): Json {
  return Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === "string" ||
        typeof item === "number" ||
        typeof item === "boolean",
    )
    ? value.map(String).join(separator)
    : value;
}

/** Why the operations do not make a provider, if they do not. */
function compiles(
  operations: readonly ImportedOperation[],
): string | undefined {
  try {
    compileProvider({
      name: "openapi",
      hosts: ["https://openapi.invalid"],
      operations: operations.map(importedOperation),
    });
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : "Not a valid operation";
  }
}

/** An operation of the document that is not imported. */
class Skip extends Error {}

type Node = Readonly<Record<string, unknown>>;

/** Reads a document's operations, and the schemas they use from its components. */
class Reader {
  readonly #document: Node;
  /** OpenAPI 3.0 schemas are not quite JSON Schema, and are rewritten into it. */
  readonly #v30: boolean;

  constructor(document: Node, v30: boolean) {
    this.#document = document;
    this.#v30 = v30;
  }

  operation(
    path: string,
    method: HttpMethod,
    item: Node,
    given: unknown,
  ): Omit<ImportedOperation, "effect"> {
    if (!isObject(given)) throw new Skip("The operation is not an object");
    if (given.servers !== undefined || item.servers !== undefined)
      throw new Skip(
        "It is sent to servers of its own, not the provider's address",
      );
    const name = nameOf(given.operationId, method, path);

    // An operation's parameters replace the path's of the same name and place.
    const parameters = new Map<string, Node>();
    for (const list of [item.parameters, given.parameters]) {
      if (list === undefined) continue;
      if (!Array.isArray(list)) throw new Skip("parameters is a list");
      for (const entry of list) {
        const parameter = this.#resolve(entry, "parameters");
        if (
          typeof parameter.name !== "string" ||
          typeof parameter.in !== "string"
        )
          throw new Skip("A parameter has a name and a place");
        parameters.set(`${parameter.in}:${parameter.name}`, parameter);
      }
    }

    const properties: Record<string, JsonSchema> = {};
    const required: string[] = [];
    const fields: Record<string, Place> = {};
    const joined: Record<string, Separator> = {};
    const defs = new Set<string>();
    const add = (
      field: string,
      place: Place,
      schema: JsonSchema,
      must: boolean,
    ) => {
      if (Object.hasOwn(fields, field))
        throw new Skip(
          `${field} is the name of two fields: its ${fields[field]} and its ${place}`,
        );
      fields[field] = place;
      properties[field] = schema;
      if (must) required.push(field);
    };

    for (const parameter of parameters.values()) {
      const place = parameter.in as string;
      const field = parameter.name as string;
      if (place === "cookie") {
        if (parameter.required === true)
          throw new Skip(`It needs the cookie ${field}, which is not sent`);
        continue;
      }
      if (place === "header" && IGNORED_HEADERS.has(field.toLowerCase()))
        continue;
      if (place !== "path" && place !== "query" && place !== "header")
        throw new Skip(
          `The parameter ${field} is in ${place}, which is not a place`,
        );
      if (place === "header" && !isHeaderName(field))
        throw new Skip(`The header ${field} is not one a request may set`);
      if (parameter.content !== undefined)
        throw new Skip(
          `The parameter ${field} is encoded as content, which is not sent`,
        );
      const separator = this.#separatorOf(field, place, parameter);
      if (separator !== undefined) joined[field] = separator;
      const schema = this.#schema(parameter.schema ?? {}, defs);
      add(
        field,
        place,
        withAnnotations(schema, parameter),
        place === "path" || parameter.required === true,
      );
    }

    const placeholders = [...path.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]);
    for (const placeholder of placeholders)
      if (placeholder === undefined || fields[placeholder] !== "path")
        throw new Skip(`The path segment {${placeholder}} has no parameter`);
    for (const [field, place] of Object.entries(fields))
      if (place === "path" && !placeholders.includes(field))
        throw new Skip(`The path parameter ${field} is not in the path`);

    if (given.requestBody !== undefined) {
      const body = this.#resolve(given.requestBody, "requestBodies");
      const content = isObject(body.content) ? body.content : {};
      const json = Object.entries(content).find(([type]) => isJsonType(type));
      if (json === undefined)
        throw new Skip(
          `Its body is ${Object.keys(content).join(", ") || "not described"}, and only JSON is sent`,
        );
      if (method === "GET" || method === "HEAD")
        throw new Skip(
          `It sends a body with ${method}, which cannot carry one`,
        );
      const media = isObject(json[1]) ? json[1] : {};
      add(
        BODY_FIELD,
        "body",
        withAnnotations(this.#schema(media.schema ?? {}, defs), body),
        body.required === true,
      );
    }

    const $defs = this.#defs(defs);
    const hasOperationId =
      typeof given.operationId === "string" && given.operationId.trim() !== "";
    const words = describe(given, method, path, name, hasOperationId);
    return {
      name,
      method,
      path,
      ...words,
      ...(given.deprecated === true ? { deprecated: true as const } : {}),
      input: {
        type: "object",
        properties,
        ...(required.length === 0 ? {} : { required }),
        additionalProperties: false,
        ...($defs === undefined ? {} : { $defs }),
      },
      fields,
      ...(Object.keys(joined).length === 0 ? {} : { joined }),
    };
  }

  /**
   * How a list of the parameter is sent, as the document's `style` and `explode` say: one value
   * with a separator, or, for a query without one, the parameter once for each item. A style that
   * is neither, and an object, are not sent.
   */
  #separatorOf(
    field: string,
    place: string,
    parameter: Node,
  ): Separator | undefined {
    const style = parameter.style ?? (place === "query" ? "form" : "simple");
    // Only `form` explodes unless the document says otherwise.
    const explode = parameter.explode ?? style === "form";
    const type = this.#typeOf(parameter.schema);
    if (type.includes("object"))
      throw new Skip(
        `The ${place} parameter ${field} is an object, which is not sent`,
      );
    // Only a list is joined: a field whose schema names other types is sent as it is.
    const list = type.length === 0 || type.includes("array");
    if (place === "query") {
      const separator =
        style === "form"
          ? ","
          : style === "spaceDelimited"
            ? " "
            : style === "pipeDelimited"
              ? "|"
              : undefined;
      if (separator === undefined)
        throw new Skip(
          `The query parameter ${field} is sent as ${String(style)}, which is not supported`,
        );
      return explode === true || !list ? undefined : separator;
    }
    if (style !== "simple")
      throw new Skip(
        `The ${place} parameter ${field} is sent as ${String(style)}, which is not supported`,
      );
    // A path segment or a header is one value, so a list in one is always joined.
    return list ? "," : undefined;
  }

  /** The types a parameter's schema names, following a reference to the components. */
  #typeOf(schema: unknown, depth = 0): readonly string[] {
    if (!isObject(schema) || depth > 8) return [];
    if (typeof schema.$ref === "string")
      return this.#typeOf(this.#component(schema.$ref), depth + 1);
    if (typeof schema.type === "string") return [schema.type];
    if (Array.isArray(schema.type))
      return schema.type.filter(
        (one): one is string => typeof one === "string",
      );
    return [];
  }

  /** A parameter or a body, which may be a reference to one of the components. */
  #resolve(value: unknown, kind: "parameters" | "requestBodies"): Node {
    let node = value;
    for (let depth = 0; isObject(node) && node.$ref !== undefined; depth++) {
      const ref = node.$ref;
      if (
        typeof ref !== "string" ||
        !ref.startsWith(`#/components/${kind}/`) ||
        depth > 8
      )
        throw new Skip(
          `The reference ${String(ref)} is not one of the document's ${kind}`,
        );
      node = this.#component(ref);
    }
    if (!isObject(node)) throw new Skip(`A reference in ${kind} finds nothing`);
    return node;
  }

  #component(ref: string): unknown {
    let node: unknown = this.#document;
    for (const part of ref.slice(2).split("/")) {
      const key = part.replaceAll("~1", "/").replaceAll("~0", "~");
      node = isObject(node) && Object.hasOwn(node, key) ? node[key] : undefined;
    }
    return node;
  }

  /** Every schema of the components the operation uses, under `$defs`. */
  #defs(names: Set<string>): Record<string, JsonSchema> | undefined {
    if (names.size === 0) return undefined;
    const schemas = this.#component("#/components/schemas");
    const defs: Record<string, JsonSchema> = {};
    // Converting one may name others, which join the set and are converted in turn.
    const queue = [...names];
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      if (Object.hasOwn(defs, next)) continue;
      const schema =
        isObject(schemas) && Object.hasOwn(schemas, next)
          ? schemas[next]
          : undefined;
      if (schema === undefined)
        throw new Skip(
          `The schema ${next} is not in the document's components`,
        );
      const more = new Set<string>();
      defs[next] = this.#schema(schema, more);
      for (const name of more) if (!Object.hasOwn(defs, name)) queue.push(name);
    }
    return defs;
  }

  /**
   * A schema of the document as JSON Schema 2020-12. A reference to the components becomes one to
   * `$defs`, and is added to `defs`. What only annotates a schema for OpenAPI, such as `example`
   * or `xml`, is left out, as are properties only a response has.
   */
  #schema(schema: unknown, defs: Set<string>): JsonSchema {
    if (typeof schema === "boolean") return schema;
    if (!isObject(schema)) throw new Skip("A schema is not an object");
    const ref = schema.$ref;
    let target: string | undefined;
    if (ref !== undefined) {
      const prefix = "#/components/schemas/";
      if (typeof ref !== "string" || !ref.startsWith(prefix))
        throw new Skip(
          `The reference ${String(ref)} is not one of the document's schemas`,
        );
      const [name, ...rest] = ref.slice(prefix.length).split("/");
      if (name === undefined || name === "")
        throw new Skip(`The reference ${ref} names no schema`);
      defs.add(name.replaceAll("~1", "/").replaceAll("~0", "~"));
      target = `#/$defs/${[name, ...rest].join("/")}`;
      // In 3.0 what is beside a reference is ignored.
      if (this.#v30) return { $ref: target };
    }
    const out: Record<string, Json> = {};
    for (const [key, value] of Object.entries(schema)) {
      if (key === "$ref") continue;
      if (SUBSCHEMA.has(key)) {
        out[key] = this.#schema(value, defs);
      } else if (SUBSCHEMA_MAP.has(key) && isObject(value)) {
        out[key] = Object.fromEntries(
          Object.entries(value).map(([name, one]) => [
            name,
            this.#schema(one, defs),
          ]),
        );
      } else if (SUBSCHEMA_LIST.has(key) && Array.isArray(value)) {
        out[key] = value.map((one) => this.#schema(one, defs));
      } else if (key === "items") {
        // 3.0 and 2020-12 have one schema for every item; a list was the tuple form of old drafts.
        if (Array.isArray(value))
          throw new Skip("A tuple of items is not read");
        out[key] = this.#schema(value, defs);
      } else if (KEPT.has(key)) {
        out[key] = value as Json;
      }
    }
    if (target !== undefined) out.$ref = target;
    if (this.#v30) {
      for (const bound of ["Minimum", "Maximum"] as const) {
        const exclusive = schema[`exclusive${bound}`];
        const value = schema[bound.toLowerCase()];
        if (exclusive === true && typeof value === "number") {
          out[`exclusive${bound}`] = value;
          delete out[bound.toLowerCase()];
        } else if (typeof exclusive === "boolean")
          delete out[`exclusive${bound}`];
      }
      if (schema.nullable === true) {
        if (typeof out.type === "string") out.type = [out.type, "null"];
        if (Array.isArray(out.enum) && !out.enum.includes(null))
          out.enum = [...out.enum, null];
      }
    }
    // A property only a response has is not the caller's to send, even where it is required.
    if (isObject(out.properties)) {
      const own = out.properties as Record<string, Json>;
      const responseOnly = Object.keys(own).filter((key) => {
        const one = own[key];
        return isObject(one) && one.readOnly === true;
      });
      if (responseOnly.length > 0) {
        out.properties = Object.fromEntries(
          Object.entries(own).filter(([key]) => !responseOnly.includes(key)),
        );
        if (Array.isArray(out.required))
          out.required = out.required.filter(
            (key) => typeof key !== "string" || !responseOnly.includes(key),
          );
      }
    }
    return out;
  }
}

const SUBSCHEMA = new Set([
  "additionalProperties",
  "not",
  "if",
  "then",
  "else",
  "contains",
  "propertyNames",
  "unevaluatedItems",
  "unevaluatedProperties",
]);
const SUBSCHEMA_MAP = new Set([
  "properties",
  "patternProperties",
  "dependentSchemas",
]);
const SUBSCHEMA_LIST = new Set(["allOf", "anyOf", "oneOf", "prefixItems"]);
const KEPT = new Set([
  "type",
  "enum",
  "const",
  "required",
  "format",
  "title",
  "description",
  "default",
  "examples",
  "deprecated",
  "readOnly",
  "writeOnly",
  "multipleOf",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "minLength",
  "maxLength",
  "pattern",
  "minItems",
  "maxItems",
  "uniqueItems",
  "minContains",
  "maxContains",
  "minProperties",
  "maxProperties",
  "dependentRequired",
  "contentEncoding",
  "contentMediaType",
]);

/** A field's schema with what the parameter or body says of it. */
function withAnnotations(schema: JsonSchema, given: Node): JsonSchema {
  if (typeof schema === "boolean") return schema;
  const description =
    typeof given.description === "string" ? given.description.trim() : "";
  return {
    ...schema,
    ...(description === "" ? {} : { description }),
    ...(given.deprecated === true ? { deprecated: true } : {}),
  };
}

function isJsonType(type: string): boolean {
  const media = type.split(";")[0]?.trim().toLowerCase() ?? "";
  return (
    media === "application/json" || /^application\/[^/]+\+json$/.test(media)
  );
}

/**
 * The operation's name from its `operationId` in kebab case, or from its method and path when it
 * has none, as `get-pets-pet-id`.
 */
function nameOf(operationId: unknown, method: string, path: string): string {
  const given =
    typeof operationId === "string" && operationId.trim() !== ""
      ? operationId
      : `${method} ${path}`;
  const name = given
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/[-.]*([-.])[-.]*/g, "$1")
    .replace(/^[-.]|[-.]$/g, "");
  if (name === "" || name.length > NAME_MAX)
    throw new Skip(
      `Its operationId ${JSON.stringify(given)} makes no name of up to ${NAME_MAX} letters and digits`,
    );
  return name;
}

const PLACEHOLDER_SUMMARY_RE =
  /^(?:(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\S+|\(experimental\)\.?)$/i;

const REST_ACTION_SUFFIXES: ReadonlyArray<readonly [string, string]> = [
  ["-partial-update", "Update"],
  ["-retrieve", "Get"],
  ["-destroy", "Delete"],
  ["-delete", "Delete"],
  ["-create", "Create"],
  ["-update", "Update"],
  ["-list", "List"],
];

const METHOD_VERBS: Readonly<Record<string, string>> = {
  GET: "Get",
  POST: "Create",
  PUT: "Update",
  PATCH: "Update",
  DELETE: "Delete",
  HEAD: "Check",
  OPTIONS: "Inspect",
};

function usableLine(text: string): string {
  return PLACEHOLDER_SUMMARY_RE.test(text) ? "" : text;
}

function sentence(phrase: string): string {
  const trimmed = phrase.trim();
  if (trimmed === "") return trimmed;
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}

/**
 * Turns an imported operation name (or HTTP method + path when no `operationId`
 * was provided) into a concise natural-language sentence instead of a raw
 * `METHOD /path` string.
 */
export function fallbackOperationSummary(
  name: string,
  method: string,
  path: string,
  hasOperationId = true,
): string {
  const trimmed = name.trim();
  if (hasOperationId && trimmed !== "") {
    const lower = trimmed.toLowerCase();
    for (const [suffix, verb] of REST_ACTION_SUFFIXES) {
      if (lower.endsWith(suffix) && trimmed.length > suffix.length) {
        const subject = trimmed
          .slice(0, trimmed.length - suffix.length)
          .replace(/[-_.]+/g, " ")
          .trim();
        if (subject !== "") return sentence(`${verb} ${subject.toLowerCase()}`);
      }
    }
    const words = trimmed.replace(/[-_.]+/g, " ").trim();
    if (words !== "") return sentence(words);
  }

  const verb = METHOD_VERBS[method.toUpperCase()] ?? method.toUpperCase();
  const segments = path
    .split("/")
    .map((part) => part.trim())
    .filter(
      (part) =>
        part !== "" &&
        !/^\{.*\}$/.test(part) &&
        !/^v\d+$/i.test(part) &&
        part.toLowerCase() !== "api",
    )
    .map((part) => part.replace(/[-_.:]+/g, " ").toLowerCase());
  if (segments.length > 0) {
    return sentence(`${verb} ${segments.join(" ")}`);
  }
  return sentence(trimmed.replace(/[-_.]+/g, " ") || `${verb} resource`);
}

/** What an operation says it does, in the words an operation of duang has. */
function describe(
  operation: Node,
  method: string,
  path: string,
  name: string,
  hasOperationId: boolean,
): { readonly summary: string; readonly description: string } {
  const summaryGiven = usableLine(oneLine(operation.summary));
  const descriptionGiven = paragraphs(operation.description);
  const firstDescriptionLine = usableLine(
    oneLine(descriptionGiven.split("\n")[0]),
  );
  const summary = clip(
    summaryGiven ||
      firstDescriptionLine ||
      fallbackOperationSummary(name, method, path, hasOperationId),
    SUMMARY_MAX,
  );
  const usableDescription = usableLine(descriptionGiven);
  return {
    summary,
    description: clip(usableDescription || summary, DESCRIPTION_MAX),
  };
}

function oneLine(value: unknown): string {
  if (typeof value !== "string") return "";
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed
  return value.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim();
}

function paragraphs(value: unknown): string {
  if (typeof value !== "string") return "";
  return (
    value
      .replace(/\r\n?/g, "\n")
      // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed
      .replace(/[\t\u0000-\u0009\u000b-\u001f\u007f-\u009f]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
}

function isObject(value: unknown): value is Node {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
