import type {
  Fields,
  InputData,
  Json,
  JsonSchema,
  Operation,
} from "../definition/definition";
import { at } from "../definition/definition";
import { pathParts, placeholderOf, segmentValue } from "../definition/match";
import {
  bodyText,
  isJsonType,
  json,
  mediaType,
  NativeInputError,
  object,
  pairs,
} from "../native/fields";
import {
  type InputValidation,
  MAX_JSON_DEPTH,
  undescribedParameters,
  validateInput,
} from "./input";
import {
  type PreparedBody,
  type PreparedRequest,
  prepareFormBody,
} from "./request";
import { parseStrictJson, StrictJsonError } from "./strict-json";

/**
 * A request to an operation's address read as the operation's input: the values of its path's
 * placeholders, its query, its headers and its body. What a URL or a header carries is text, so a
 * value is read as the number or the truth value its schema says it is, where it is written as
 * one; the schema then checks it. A request the operation does not match is not given here.
 */
export function readRequest(
  operation: Operation,
  request: Pick<PreparedRequest, "url" | "headers" | "body">,
  policy: "strict" | "byok" | "billed" = "strict",
): InputValidation & {
  readonly form?: Extract<PreparedBody, { kind: "form" }>;
} {
  const schema = operation.input;
  const part = (name: string): Readonly<Record<string, JsonSchema>> => {
    const given = schema.properties[name];
    return given !== null &&
      typeof given === "object" &&
      typeof given.properties === "object" &&
      given.properties !== null
      ? (given.properties as Readonly<Record<string, JsonSchema>>)
      : {};
  };
  let lossyNumber = false;
  const typed = (value: string, described: JsonSchema | undefined) => {
    const result = typedValue(value, described, schema);
    if (typeof result !== "number") return result;
    // The original text goes on the wire. Never compute a hold from a rounded value.
    try {
      return parseStrictJson(value);
    } catch (error) {
      if (!(error instanceof StrictJsonError)) throw error;
      lossyNumber = true;
      return value;
    }
  };

  const url = new URL(request.url);
  const base = new URL(operation.request.baseUrl);
  const prefix = base.pathname.replace(/\/$/, "");
  const rest = url.pathname.slice(prefix.length);
  const actual = pathParts(rest === "" ? "/" : rest);
  const path: Record<string, Json> = Object.create(null);
  pathParts(operation.request.path).forEach((template, at) => {
    const placeholder = placeholderOf(template);
    if (placeholder === undefined) return;
    path[placeholder.name] = typed(
      segmentValue(template, actual[at] ?? ""),
      part("path")[placeholder.name],
    );
  });

  const query: Record<string, Json> = Object.create(null);
  for (const name of new Set(url.searchParams.keys())) {
    const values = url.searchParams.getAll(name);
    const described = part("query")[name];
    const list = isList(described, schema);
    query[name] =
      values.length > 1 || list
        ? values.map((value) => typed(value, itemsOf(described, schema)))
        : typed(values[0] as string, described);
  }

  // The headers an operation is always sent with are its own, and no input of a caller's; another
  // value of one is the caller's, and is left in for the input to be refused for it.
  const headers: Record<string, Json> = Object.create(null);
  for (const [name, value] of Object.entries(request.headers))
    if (operation.request.headers[name] === value) continue;
    else if (Object.hasOwn(part("headers"), name))
      headers[name] = typed(value, part("headers")[name]);
    else headers[name] = value;

  if (lossyNumber && policy !== "byok")
    return {
      kind: "invalid_input",
      fields: [
        {
          at: "",
          problem: "numeric parameters must preserve decimal precision",
        },
      ],
    };

  let body: Json | undefined;
  const formOperation = operation.request.bodyEncoding === "form";
  const encoded =
    formOperation &&
    (request.body?.kind === "text" || request.body?.kind === "bytes");
  if (encoded) {
    const location = request.body.kind === "bytes" ? "/bodyBase64" : "/body";
    if (mediaType(request.headers) !== "application/x-www-form-urlencoded")
      return {
        kind: "invalid_input",
        fields: [
          {
            at: location,
            problem:
              "send a JSON object or an application/x-www-form-urlencoded body",
          },
        ],
      };
    try {
      body = readForm(bodyText(request.body), location, schema);
    } catch (error) {
      if (!(error instanceof NativeInputError)) throw error;
      return error.invalid();
    }
  } else if (
    request.body?.kind === "bytes" &&
    operation.input.properties.body !== undefined
  ) {
    if (!isJsonType(mediaType(request.headers)))
      return {
        kind: "invalid_input",
        fields: [
          {
            at: "/bodyBase64",
            problem: "requires a JSON content-type for this operation",
          },
        ],
      };
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        request.body.value,
      );
    } catch {
      return {
        kind: "invalid_input",
        fields: [
          {
            at: "/bodyBase64",
            problem: "must contain UTF-8 for this operation",
          },
        ],
      };
    }
    try {
      body = parseStrictJson(text);
    } catch (error) {
      if (!(error instanceof StrictJsonError)) throw error;
      return {
        kind: "invalid_input",
        fields: [{ at: `/bodyBase64${error.at}`, problem: error.message }],
      };
    }
  } else {
    body = jsonBody(request);
  }
  const given: InputData = {
    ...(Object.keys(path).length === 0 ? {} : { path }),
    ...(Object.keys(query).length === 0 ? {} : { query: query as Fields }),
    ...(Object.keys(headers).length === 0 ? {} : { headers }),
    ...(body === undefined ? {} : { body }),
  };
  const checked = validateInput(
    operation,
    given,
    policy === "byok" ? "advisory" : "strict",
  );
  if (checked.kind === "valid" && policy === "billed") {
    // Opaque bytes cannot disappear from the input used to bound a paid call.
    if (request.body !== undefined && body === undefined)
      return {
        kind: "invalid_input",
        fields: [{ at: "/bodyBase64", problem: "cannot price an opaque body" }],
      };
    const fields = undescribedParameters(operation, checked.input);
    if (fields.length > 0) return { kind: "invalid_input", fields };
  }
  // Validate the nested input before flattening it for the wire, including on dry runs.
  if (
    checked.kind === "invalid_input" ||
    body === undefined ||
    !formOperation ||
    encoded
  )
    return checked;
  const form = prepareFormBody(body, request.headers);
  return form.kind === "invalid_input" ? form : { ...checked, form };
}

type FormTree = Map<string, string | FormTree>;

// Validate the same nested input as JSON without rewriting a caller's encoded bytes.
function readForm(
  text: string,
  location: string,
  schema: Operation["input"],
): Json {
  const fields: FormTree = new Map();
  const invalid = () =>
    new NativeInputError(
      location,
      "use unique form fields with named keys and consecutive zero-based array indices",
    );
  for (const [name, values] of pairs(text, location)) {
    const [value] = values;
    if (
      value === undefined ||
      values.length !== 1 ||
      !/^[^[\]]+(?:\[[^[\]]+\])*$/.test(name)
    )
      throw invalid();
    const path = name.match(/[^[\]]+/g);
    if (!path || path.length > MAX_JSON_DEPTH || path.includes("__proto__"))
      throw invalid();
    let parent = fields;
    for (const key of path.slice(0, -1)) {
      const child = parent.get(key) ?? new Map<string, string | FormTree>();
      if (typeof child === "string") throw invalid();
      parent.set(key, child);
      parent = child;
    }
    const key = path.at(-1);
    if (key === undefined || parent.has(key)) throw invalid();
    parent.set(key, value);
  }

  const decode = (
    node: string | FormTree,
    spec: JsonSchema | undefined,
  ): Json => {
    if (typeof node === "string") {
      const value = typedValue(node, spec, schema);
      // The original decimal goes on the wire, so reject any loss of precision.
      return typeof value === "number" ? json(node, location) : value;
    }
    if (isList(spec, schema)) {
      const item = itemsOf(spec, schema);
      // Never size an array from an untrusted index.
      return Array.from({ length: node.size }, (_, index) => {
        const child = node.get(String(index));
        if (child === undefined) throw invalid();
        return decode(child, item);
      });
    }
    const described = resolved(spec, schema);
    return Object.fromEntries(
      Array.from(node, ([key, child]) => {
        const property =
          at(described, "properties", key) ??
          at(described, "additionalProperties");
        return [
          key,
          decode(
            child,
            object(property) || typeof property === "boolean"
              ? property
              : undefined,
          ),
        ];
      }),
    );
  };
  return decode(fields, schema.properties.body);
}

/**
 * A request's body as JSON: as it was given, the fields of a form, or the JSON that bytes sent
 * as JSON are. Other bytes are no JSON, and stay what the provider is sent.
 */
export function jsonBody(request: {
  readonly headers: PreparedRequest["headers"];
  readonly body?: PreparedRequest["body"] | undefined;
}): Json | undefined {
  const { body } = request;
  if (body === undefined) return undefined;
  if (body.kind === "json" || body.kind === "text") return body.value;
  if (body.kind === "form") return body.fields as Json;
  if (!isJsonType(mediaType(request.headers))) return undefined;
  try {
    return parseStrictJson(
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        body.value,
      ),
    );
  } catch {
    return undefined;
  }
}

/** The schema a local reference points at, or the schema itself. */
function resolved(
  described: JsonSchema | undefined,
  root: JsonSchema,
  seen = 0,
): JsonSchema | undefined {
  if (described === undefined || typeof described !== "object")
    return described;
  const ref = described.$ref;
  if (typeof ref !== "string" || !ref.startsWith("#/") || seen > 20)
    return described;
  let at: unknown = root;
  for (const step of ref.slice(2).split("/"))
    at =
      at !== null && typeof at === "object"
        ? (at as Record<string, unknown>)[
            decodeURIComponent(step).replaceAll("~1", "/").replaceAll("~0", "~")
          ]
        : undefined;
  return resolved(at as JsonSchema | undefined, root, seen + 1);
}

/** The kinds of value a schema allows, as far as reading text needs them. */
function kindsOf(
  described: JsonSchema | undefined,
  root: JsonSchema,
): string[] {
  const schema = resolved(described, root);
  if (schema === undefined || typeof schema !== "object") return [];
  if (typeof schema.type === "string") return [schema.type];
  if (Array.isArray(schema.type))
    return schema.type.filter((one): one is string => typeof one === "string");
  const values = Array.isArray(schema.enum)
    ? schema.enum
    : schema.const !== undefined
      ? [schema.const]
      : undefined;
  if (values !== undefined)
    return [
      ...new Set(
        values.map((value) =>
          typeof value === "number"
            ? "number"
            : typeof value === "boolean"
              ? "boolean"
              : "string",
        ),
      ),
    ];
  return ["anyOf", "oneOf", "allOf"].flatMap((key) =>
    Array.isArray(schema[key])
      ? (schema[key] as JsonSchema[]).flatMap((one) => kindsOf(one, root))
      : [],
  );
}

function isList(described: JsonSchema | undefined, root: JsonSchema): boolean {
  return kindsOf(described, root).includes("array");
}

function itemsOf(
  described: JsonSchema | undefined,
  root: JsonSchema,
): JsonSchema | undefined {
  const schema = resolved(described, root);
  return schema !== undefined && typeof schema === "object"
    ? (schema.items as JsonSchema | undefined)
    : undefined;
}

/** Text as the value its schema says it is, where it is written as one; otherwise the text. */
function typedValue(
  value: string,
  described: JsonSchema | undefined,
  root: JsonSchema,
): Json {
  const kinds = kindsOf(described, root);
  if (kinds.includes("string") || kinds.length === 0) return value;
  if (
    (kinds.includes("number") || kinds.includes("integer")) &&
    /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/.test(value)
  )
    return Number(value);
  if (kinds.includes("boolean") && (value === "true" || value === "false"))
    return value === "true";
  if (kinds.includes("null") && value === "null") return null;
  return value;
}
