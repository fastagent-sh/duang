import {
  type Effect,
  type HttpMethod,
  isHeaderName,
  isHeaderValue,
} from "../definition/definition";
import {
  matchRequest,
  type ProviderSet,
  parseAddress,
} from "../definition/match";
import { injectionOf } from "../request/auth";
import { type InvalidInput, jsonProblem, pointer } from "../request/input";
import { jsonBody } from "../request/parse";
import type { PreparedBody, PreparedRequest } from "../request/request";
import {
  bodyText,
  isJsonType,
  json,
  mediaType,
  NativeInputError,
  object,
  pairs,
} from "./fields";

export type NativeAssembly =
  | InvalidInput
  | { readonly kind: "unknown_provider" }
  | {
      readonly kind: "assembled";
      readonly provider: string;
      readonly operation?: string;
      readonly effect: Effect;
      readonly request: PreparedRequest;
    };

/**
 * Headers a caller cannot set. A credential is duang's to place, and the rest decide where a request
 * goes, who it claims to come from, or how it is framed, which only the HTTP client may say.
 */
const FORBIDDEN_HEADERS = new Set([
  // The matched method determines read/write access and idempotency.
  "x-http-method-override",
  "x-http-method",
  "x-method-override",
  "authorization",
  "cookie",
  "host",
  "forwarded",
  "via",
  "x-real-ip",
  "true-client-ip",
  "connection",
  "keep-alive",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "content-length",
  "expect",
]);
const FORBIDDEN_PREFIXES = ["x-forwarded-", "proxy-", "cf-", "sec-"];

/** Credential-free native request. The providers are the catalog's and the current team's only. */
export function assembleNative(
  catalog: ProviderSet,
  given: unknown,
): NativeAssembly {
  try {
    return assemble(catalog, given);
  } catch (error) {
    if (!(error instanceof NativeInputError)) throw error;
    return error.invalid();
  }
}

function assemble(catalog: ProviderSet, given: unknown): NativeAssembly {
  const problem = jsonProblem(given);
  if (problem) return { kind: "invalid_input", fields: [problem] };
  if (!object(given)) throw new NativeInputError("", "must be an object");
  for (const key of Object.keys(given))
    if (
      !["method", "url", "query", "headers", "body", "bodyBase64"].includes(key)
    )
      throw new NativeInputError(pointer(key), "is not a native request field");
  if (
    typeof given.method !== "string" ||
    !["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].includes(
      given.method.toUpperCase(),
    )
  )
    throw new NativeInputError("/method", "must be a supported HTTP method");
  const method = given.method.toUpperCase() as HttpMethod;
  if (typeof given.url !== "string" || !parseAddress(given.url))
    throw new NativeInputError(
      "/url",
      "must be an unambiguous HTTPS URL without credentials",
    );
  let url = given.url;
  if (given.query !== undefined) {
    if (!object(given.query))
      throw new NativeInputError("/query", "must be an object");
    const added: string[] = [];
    for (const [name, value] of Object.entries(given.query)) {
      if (name === "" || !name.isWellFormed())
        throw new NativeInputError(
          "/query",
          "must use well-formed, nonempty names",
        );
      for (const item of Array.isArray(value) ? value : [value]) {
        if (
          !["string", "number", "boolean"].includes(typeof item) ||
          !String(item).isWellFormed()
        )
          throw new NativeInputError(
            `/query${pointer(name)}`,
            "must be a scalar or array of scalars",
          );
        added.push(
          `${encodeURIComponent(name)}=${encodeURIComponent(String(item))}`,
        );
      }
    }
    if (added.length > 0)
      url +=
        (url.includes("?") ? (url.endsWith("?") ? "" : "&") : "?") +
        added.join("&");
  }
  const query = pairs(parseAddress(url)?.query ?? "", "/query");
  const headers: Record<string, string> = Object.create(null);
  // The name each header was given under, so that a problem points at what the caller wrote.
  const givenNames: Record<string, string> = Object.create(null);
  if (given.headers !== undefined) {
    if (!object(given.headers))
      throw new NativeInputError("/headers", "must be an object");
    for (const [name, value] of Object.entries(given.headers)) {
      const lower = name.toLowerCase();
      if (
        !isHeaderName(name) ||
        FORBIDDEN_HEADERS.has(lower) ||
        FORBIDDEN_PREFIXES.some((prefix) => lower.startsWith(prefix))
      )
        throw new NativeInputError(
          `/headers${pointer(name)}`,
          "is a forbidden request header",
        );
      if (typeof value !== "string" || !isHeaderValue(value))
        throw new NativeInputError(
          `/headers${pointer(name)}`,
          "must be a valid HTTP header value",
        );
      if (Object.hasOwn(headers, lower))
        throw new NativeInputError(
          `/headers${pointer(name)}`,
          "must not repeat a header name",
        );
      headers[lower] = value;
      givenNames[lower] = name;
    }
  }
  let body: PreparedBody | undefined;
  if (Object.hasOwn(given, "body") && Object.hasOwn(given, "bodyBase64"))
    throw new NativeInputError("/bodyBase64", "cannot be combined with body");
  if (Object.hasOwn(given, "body")) {
    // This also checks strings and keys for unpaired surrogates before UTF-8 encoding can replace them.
    const value = json(JSON.stringify(given.body), "/body");
    body =
      typeof value === "string"
        ? { kind: "text", value }
        : { kind: "json", value };
  }
  if (Object.hasOwn(given, "bodyBase64")) {
    if (
      typeof given.bodyBase64 !== "string" ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
        given.bodyBase64,
      )
    )
      throw new NativeInputError(
        "/bodyBase64",
        "must be canonical padded base64",
      );
    const decoded = atob(given.bodyBase64);
    if (btoa(decoded) !== given.bodyBase64)
      throw new NativeInputError(
        "/bodyBase64",
        "must be canonical padded base64",
      );
    body = {
      kind: "bytes",
      value: Uint8Array.from(decoded, (char) => char.charCodeAt(0)),
    };
  }
  if (body !== undefined && (method === "GET" || method === "HEAD"))
    throw new NativeInputError("/body", "GET and HEAD cannot carry a body");
  const matched = matchRequest(catalog, {
    method,
    url,
    body: jsonBody({ headers, body }),
  });
  if (matched.kind === "unknown_provider") return matched;
  if (matched.kind === "invalid_request")
    throw new NativeInputError(
      "/url",
      "does not select an unambiguous operation",
    );
  const provider = catalog.providers.find((p) => p.name === matched.provider);
  if (!provider) throw new Error("Matched provider is not in catalog");
  const operation =
    matched.kind === "matched"
      ? catalog.operation(matched.operation)
      : undefined;
  const injectsBody = injectionOf(provider, operation).some(
    (injection) => injection.in === "body",
  );
  // An override changes how we inject, not whether the provider's usual credential slot is safe
  // for caller input. Refuse both so an alternative credential cannot slip through unchanged.
  for (const injection of [
    ...(provider.auth?.inject ?? []),
    ...(operation?.auth?.inject ?? []),
  ]) {
    switch (injection.in) {
      case "basic":
        break; // Authorization was already refused above.
      case "path":
        break; // The secret goes in front of the path, where the caller has nothing to put.
      case "host":
        break; // The tenant subdomain is prepended to the host inside the vault, never from caller input.
      case "header":
        if (Object.hasOwn(headers, injection.name.toLowerCase()))
          throw new NativeInputError(
            `/headers${pointer(givenNames[injection.name.toLowerCase()] ?? injection.name)}`,
            "must not supply a credential",
          );
        break;
      case "query":
        if (query.has(injection.name))
          throw new NativeInputError(
            `/query${pointer(injection.name)}`,
            "must not supply a credential",
          );
        break;
      case "body": {
        let checked = body;
        if (checked?.kind === "text" || checked?.kind === "bytes") {
          const type = mediaType(headers);
          if (isJsonType(type))
            checked = { kind: "json", value: json(bodyText(checked), "/body") };
          else if (type === "application/x-www-form-urlencoded") {
            checked = {
              kind: "form",
              fields: Object.fromEntries(pairs(bodyText(checked), "/body")),
            };
          } else
            throw new NativeInputError(
              "/body",
              "checking body credentials requires JSON or form content-type",
            );
        }
        if (injectsBody && checked?.kind === "json" && !object(checked.value))
          throw new NativeInputError(
            "/body",
            "body credential injection requires an object",
          );
        const fields =
          checked?.kind === "form" ? checked.fields : checked?.value;
        if (object(fields) && Object.hasOwn(fields, injection.name))
          throw new NativeInputError(
            `/body${pointer(injection.name)}`,
            "must not supply a credential",
          );
        // Only an actual body injection needs a structured representation. An inactive
        // provider default must not reserialize a caller's otherwise untouched native body.
        if (injectsBody) body = checked;
        break;
      }
    }
  }
  const identity = operation === undefined ? {} : { operation: operation.key };
  return {
    kind: "assembled",
    provider: provider.name,
    ...identity,
    effect: matched.effect,
    request: {
      provider: provider.name,
      ...identity,
      method,
      url,
      // The headers an operation is always sent with, such as the `user-agent` that a provider
      // refuses a request without, are the operation's, and a caller's own value for one is
      // refused when the request is read as the operation's input.
      headers: { ...operation?.request.headers, ...headers },
      ...(body === undefined ? {} : { body }),
    },
  };
}
