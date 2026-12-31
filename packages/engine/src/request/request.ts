import {
  type Catalog,
  type Fields,
  type HttpMethod,
  type Input,
  type InputData,
  type InputOut,
  isHeaderName,
  isHeaderValue,
  type Json,
  type JsonOut,
  type Operation,
} from "../definition/definition";
import { isSafePath, matchRequest } from "../definition/match";
import { mediaType, object } from "../native/fields";
import { suppliedCredentials } from "./auth";
import { graphqlOf, jsonrpcMethodOf } from "./document";
import {
  type InputFieldError,
  type InvalidInput,
  pointer,
  validateInput,
} from "./input";

export type PreparedBody =
  | { readonly kind: "json"; readonly value: Json }
  | {
      readonly kind: "form";
      readonly fields: Readonly<Record<string, string | readonly string[]>>;
    }
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "bytes"; readonly value: Uint8Array };
/** No credentials or credential resolver: only the credential service may turn this into an outbound request. */
export interface PreparedRequest {
  readonly provider: string;
  /** Absent when a native request matches no operation. */
  readonly operation?: string;
  readonly method: HttpMethod;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: PreparedBody;
}
export type RequestPreparation =
  | InvalidInput
  | { readonly kind: "unknown_operation" }
  | {
      readonly kind: "prepared";
      readonly request: PreparedRequest;
      /** The input as the operation's rules read it. */
      readonly input: Input;
    };

export function prepareRequest(
  catalog: Pick<Catalog, "providers" | "operation">,
  operationId: string,
  given: unknown,
): RequestPreparation {
  const operation = catalog.operation(operationId);
  if (operation === undefined) return { kind: "unknown_operation" };
  const validation = validateInput(operation, given);
  if (validation.kind === "invalid_input") return validation;
  const built = buildRequest(catalog, operation, validation.input);
  return built.kind === "prepared"
    ? { ...built, input: validation.input }
    : built;
}

/**
 * The request an accepted input makes. A value that cannot go where it is is the caller's to
 * change, and is told of at the parameter it is.
 */
export function buildRequest(
  catalog: Pick<Catalog, "providers">,
  operation: Operation,
  input: Input,
):
  | InvalidInput
  | { readonly kind: "prepared"; readonly request: PreparedRequest } {
  const { request } = operation;
  const fields: InputFieldError[] = [];
  const invalid = (part: string, name: string, problem: string) =>
    fields.push({ at: `/${part}${pointer(name)}`, problem });

  let path = request.path;
  for (const [name, value] of Object.entries(input.path)) {
    if (
      !scalar(value) ||
      String(value) === "" ||
      !String(value).isWellFormed()
    ) {
      invalid("path", name, "must be a nonempty path segment");
      continue;
    }
    const encoded = encodeURIComponent(String(value));
    if (!isSafePath(`/${encoded}`)) {
      invalid("path", name, "must not escape the request path");
      continue;
    }
    path = path.replaceAll(`{${name}}`, encoded);
  }
  for (const [, name] of path.matchAll(/\{([^{}]+)\}/g))
    if (name !== undefined && !Object.hasOwn(input.path, name))
      invalid("path", name, "is required");

  const query: [string, string][] = [];
  for (const [name, value] of Object.entries(input.query)) {
    const values = scalars(value);
    if (name === "" || values === undefined) {
      invalid("query", name, "must be a scalar or array of scalars");
      continue;
    }
    for (const item of values) query.push([name, item]);
  }

  const headers: Record<string, string> = { ...request.headers };
  for (const [name, value] of Object.entries(input.headers)) {
    if (!isHeaderName(name))
      invalid("headers", name, "is not a header a request can set");
    else if (!scalar(value) || !isHeaderValue(String(value)))
      invalid("headers", name, "must be a valid HTTP header value");
    else headers[name] = String(value);
  }

  const { body } = input;
  if (
    body !== undefined &&
    (request.method === "GET" || request.method === "HEAD")
  )
    fields.push({
      at: "/body",
      problem: "cannot be sent with a GET or a HEAD",
    });
  if (request.graphql !== undefined) {
    const document = graphqlOf(body);
    if (document?.field !== request.graphql.field)
      fields.push({
        at: "/body/query",
        problem: `must be a GraphQL document with the one field ${request.graphql.field} at its top`,
      });
    // A mutation sent as a read would go without an idempotency key, and be sent again.
    else if ((document.kind === "mutation") !== (operation.effect === "write"))
      fields.push({
        at: "/body/query",
        problem:
          operation.effect === "write"
            ? "must be a mutation, since this operation writes"
            : "must be a query, since this operation only reads",
      });
  }
  if (
    request.jsonrpc !== undefined &&
    jsonrpcMethodOf(body) !== request.jsonrpc.method
  )
    fields.push({
      at: "/body/method",
      problem: `must be ${JSON.stringify(request.jsonrpc.method)}, in a JSON-RPC 2.0 request`,
    });
  const provider =
    "provider" in catalog && typeof catalog.provider === "function"
      ? catalog.provider(operation.provider)
      : catalog.providers.find((one) => one.name === operation.provider);
  if (provider === undefined)
    throw new Error(`${operation.id} has no provider in the catalog`);
  fields.push(...suppliedCredentials(provider, operation, input));
  if (fields.length > 0) return { kind: "invalid_input", fields };

  const queryString = query
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
    )
    .join("&");
  const url =
    request.baseUrl + path + (queryString === "" ? "" : `?${queryString}`);
  // Input-controlled paths and queries must not change which operation will actually execute.
  const matched = matchRequest(catalog, { method: request.method, url, body });
  if (matched.kind !== "matched" || matched.operation !== operation.key) {
    return {
      kind: "invalid_input",
      fields: [
        { at: "", problem: "request does not select the requested operation" },
      ],
    };
  }
  let preparedBody: PreparedBody | undefined;
  if (body !== undefined) {
    if (request.bodyEncoding === "form") {
      const form = prepareFormBody(body, headers);
      if (form.kind === "invalid_input") return form;
      preparedBody = form;
    } else {
      preparedBody = { kind: "json", value: body };
    }
  }
  return {
    kind: "prepared",
    request: {
      provider: operation.provider,
      operation: operation.key,
      method: request.method,
      url,
      headers,
      ...(preparedBody === undefined ? {} : { body: preparedBody }),
    },
  };
}

export function prepareFormBody(
  body: Json,
  headers: PreparedRequest["headers"],
): Extract<PreparedBody, { kind: "form" }> | InvalidInput {
  if (!object(body))
    return {
      kind: "invalid_input",
      fields: [
        {
          at: "/body",
          problem: "must be a JSON object for form-encoded requests",
        },
      ],
    };
  const type = mediaType(headers);
  if (type !== undefined && type !== "application/x-www-form-urlencoded")
    return {
      kind: "invalid_input",
      fields: [
        {
          at: "/headers/content-type",
          problem:
            "omit content-type or use application/x-www-form-urlencoded for this operation",
        },
      ],
    };
  // A literal bracket in a key could overwrite another field after flattening.
  const ambiguous = (value: Json): boolean =>
    Array.isArray(value)
      ? value.some(ambiguous)
      : object(value) &&
        Object.entries(value).some(
          ([key, child]) => !key || /[[\]]/.test(key) || ambiguous(child),
        );
  if (ambiguous(body))
    return {
      kind: "invalid_input",
      fields: [
        { at: "/body", problem: "use nonempty form keys without brackets" },
      ],
    };
  return { kind: "form", fields: encodeFormObject(body) };
}

/**
 * Serializes a JSON object into `application/x-www-form-urlencoded` fields using bracket notation
 * for nested objects and indexed arrays (Stripe / Rails / PHP form encoding).
 */
function encodeFormObject(
  object: Readonly<Record<string, Json>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (prefix: string, value: Json): void => {
    if (value === null) return;
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      out[prefix] = String(value);
      return;
    }
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const item = value[i];
        if (item !== undefined) walk(`${prefix}[${i}]`, item);
      }
      return;
    }
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) walk(`${prefix}[${k}]`, v);
    }
  };
  for (const [key, value] of Object.entries(object)) {
    if (value !== undefined) walk(key, value);
  }
  return out;
}

/** What a definition's code gave as an input, as data: every `undefined` part, field and item left out. */
export function inputData(given: InputOut): InputData {
  const part = (fields: Readonly<Record<string, JsonOut>> | undefined) =>
    fields === undefined ? undefined : (present(fields) as Fields);
  const path = part(given.path);
  const query = part(given.query);
  const headers = part(given.headers);
  return {
    ...(path === undefined ? {} : { path }),
    ...(query === undefined ? {} : { query }),
    ...(headers === undefined ? {} : { headers }),
    ...(given.body === undefined ? {} : { body: present(given.body) }),
  };
}

/** JSON with every `undefined` field and item left out. */
export function present(value: JsonOut): Json {
  if (value === undefined) return null;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value))
    return (value as readonly JsonOut[])
      .filter((item) => item !== undefined)
      .map(present);
  return Object.fromEntries(
    Object.entries(value as { readonly [key: string]: JsonOut })
      .filter(([, item]) => item !== undefined)
      .map(([key, item]) => [key, present(item)]),
  );
}

function scalar(value: Json): value is string | number | boolean {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}
function scalars(value: Json): string[] | undefined {
  if (scalar(value))
    return String(value).isWellFormed() ? [String(value)] : undefined;
  return Array.isArray(value) &&
    value.every((item) => scalar(item) && String(item).isWellFormed())
    ? value.map(String)
    : undefined;
}

/** A request as a caller writes it: no credential, and none of the headers the definition adds. */
export interface CallerRequest {
  readonly method: HttpMethod;
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: Json;
}

/** The request that is an input of the operation, as a caller sends it. */
export function requestOf(
  catalog: Pick<Catalog, "providers">,
  operation: Operation,
  input: Input,
):
  | InvalidInput
  | { readonly kind: "request"; readonly request: CallerRequest } {
  const built = buildRequest(catalog, operation, input);
  if (built.kind !== "prepared") return built;
  const headers = Object.fromEntries(
    Object.entries(input.headers).map(([name, value]) => [name, String(value)]),
  );
  return {
    kind: "request",
    request: {
      method: built.request.method,
      url: built.request.url,
      ...(Object.keys(headers).length === 0 ? {} : { headers }),
      ...(input.body === undefined ? {} : { body: input.body }),
    },
  };
}
