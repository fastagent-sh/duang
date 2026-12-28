import { Result } from "effect";
import type {
  AuthDefinition,
  FailureRule,
  InputSchema,
  Json,
  Operation,
  OperationDefinition,
  Provider,
  ProviderAuth,
  ProviderDefinition,
  ProviderOAuth,
  ProviderTokenExchange,
  ResolvedUsage,
} from "../definition/definition";
import {
  INPUT_PARTS,
  isHeaderName,
  isHeaderValue,
} from "../definition/definition";
import { decodeProviderId } from "../definition/ids";
import {
  canonicalBaseUrl,
  hasControl,
  isSafePath,
  pathParts,
  placeholderOf,
  routeShape,
  segmentFits,
} from "../definition/match";
import { jsonProblem, validateInput } from "../request/input";
import { buildRequest } from "../request/request";
import { schemaProblems, schemaValidator } from "../request/schema";
import { checkOperationAuth, checkProviderAuth } from "./auth";
import { readGraphqlDocument } from "./graphql";
import { checkExamples, checkOperationMeta, checkProviderMeta } from "./meta";
import {
  checkNoResultIsNotAnError,
  checkResponse,
  checkTasks,
} from "./response";
import { checkSchema } from "./schema-check";
import { checkServes } from "./serves";
import {
  checkProviderCost,
  checkProviderUsage,
  resolveCost,
  resolveUsage,
} from "./usage";

/**
 * Validates one provider and returns it as the engine uses it. What is data in a definition (its
 * schemas, examples and words) must be JSON; what is code is called as the definition says. The
 * checks that only reject bad definitions run here, once, and not when a catalog is loaded.
 *
 * Two of them cost most of the time and memory: that each input schema is a schema, and that each
 * example is an input its operation takes and makes a request of. A definition that has already
 * passed them (the providers that ship are held to them by `providers/check.ts`) is compiled with
 * `trusted` and skips both; one that comes from anyone else never does.
 */
export function compileProvider(
  definition: ProviderDefinition,
  options: { readonly trusted?: boolean } = {},
): Provider {
  if (options.trusted === true) return compileTrustedProvider(definition);
  const given = definition;
  const decodedProvider = decodeProviderId(given.name);
  if (Result.isFailure(decodedProvider))
    throw new Error("Invalid provider or operation name");
  const providerName = decodedProvider.success;
  const hosts = given.hosts.map(canonicalBaseUrl);
  const defaultBaseUrl = hosts[0];
  if (defaultBaseUrl === undefined || new Set(hosts).size !== hosts.length) {
    throw new Error("Provider must have nonempty, distinct hosts");
  }
  const headers = normalizeHeaders(given.headers ?? {});
  checkProviderUsage(given.usage);
  checkProviderCost(given.cost);
  checkRule(given.failure, "failure");
  const auth = checkProviderAuth(given.auth, hosts);
  const meta = checkProviderMeta(given.meta);
  if (given.anonymous !== undefined && typeof given.anonymous !== "boolean")
    throw new Error("anonymous is true or false");
  const operationNames = new Set<string>();
  const unidentified = given.operations.map(
    (operation: OperationDefinition) => {
      name(operation.name, OPERATION_NAME);
      unique(operationNames, operation.name, "operation");
      if (operation.effect !== "read" && operation.effect !== "write")
        throw new Error("Invalid operation effect");
      for (const [what, data] of [
        ["meta", operation.meta],
        ["input", operation.input ?? null],
        ["output", operation.output ?? null],
        ["examples", operation.examples ?? null],
      ] as const)
        if (jsonProblem(data))
          throw new Error(`The ${what} of ${operation.name} is JSON data`);
      const baseUrl =
        operation.request.baseUrl === undefined
          ? defaultBaseUrl
          : canonicalBaseUrl(operation.request.baseUrl);
      if (!hosts.includes(baseUrl))
        throw new Error("Operation base URL is not registered");
      const {
        usage: operationUsage,
        cost: operationCost,
        failure: own,
        ...definition
      } = operation;
      checkRule(own, "failure");
      const providerFailure = given.failure;
      // An operation's own rule is tried first, then the provider's.
      const failure: FailureRule | undefined =
        own === undefined
          ? providerFailure
          : providerFailure === undefined
            ? own
            : (answered) => own(answered) ?? providerFailure(answered);
      const compiled: Operation = {
        ...definition,
        input: operation.input ?? NO_INPUT,
        meta: checkOperationMeta(operation.meta),
        // Its address, which `identified` completes once every operation is known.
        id: addressOf(baseUrl, operation.request.path),
        key: "",
        provider: providerName,
        ...(failure === undefined ? {} : { failure }),
        request: {
          ...operation.request,
          baseUrl,
          headers: {
            ...headers,
            ...normalizeHeaders(operation.request.headers ?? {}),
          },
        },
      };
      checkOperation(compiled);
      checkSchema(compiled.input);
      checkResponse(compiled);
      checkServes(compiled);
      const anonymous = compiled.anonymous ?? given.anonymous ?? false;
      const usage = resolveUsage(given.usage, operationUsage, anonymous);
      const cost = resolveCost(given.cost, operationCost, {
        output: compiled.output,
        anonymous,
      });
      checkOperationAuth(compiled, auth, hosts);
      const resolved: Operation = {
        ...compiled,
        ...(usage === undefined ? {} : { usage }),
        ...(cost === undefined ? {} : { cost }),
      };
      checkNoResultIsNotAnError(resolved);
      return resolved;
    },
  );
  const operations = identified(unidentified);
  checkRoutes(operations);
  const keys = new Set<string>();
  for (const { key } of operations) unique(keys, key, `operation ${key}`);
  checkTasks(operations);
  for (const ask of meta?.ask ?? [])
    if (!operationNames.has(ask.operation))
      throw new Error(
        `meta ask names ${ask.operation}, which is not an operation`,
      );
  const provider: Provider = {
    name: providerName,
    ...(meta === undefined ? {} : { meta }),
    hosts,
    ...(auth === undefined ? {} : { auth }),
    ...(given.anonymous === undefined ? {} : { anonymous: given.anonymous }),
    operations,
  };
  // An example is an input the operation takes and makes a request of, or an agent would be
  // started wrongly; making one also runs the operation's code once.
  for (const operation of operations) {
    const examples = checkExamples(operation.examples);
    for (const example of examples ?? []) {
      const checked = validateInput(operation, example.input);
      if (operation.request.graphql !== undefined && checked.kind === "valid")
        checkGraphqlExample(operation, checked.input.body);
      const built =
        checked.kind === "valid"
          ? buildRequest({ providers: [provider] }, operation, checked.input)
          : checked;
      if (built.kind !== "prepared")
        throw new Error(
          `An example of ${operation.id} is not accepted: ${built.fields.map((one) => `${one.at} ${one.problem}`).join("; ")}`,
        );
    }
  }
  // The input of a sample is one the operation takes, as an example's is.
  for (const ask of meta?.ask ?? []) {
    const operation = operations.find((one) => one.name === ask.operation);
    if (operation === undefined || ask.sample === undefined) continue;
    const checked = validateInput(operation, ask.sample.input);
    if (checked.kind !== "valid")
      throw new Error(
        `The sample of the ask for ${operation.id} is not an input it takes: ${checked.fields.map((one) => `${one.at} ${one.problem}`).join("; ")}`,
      );
    // And what it gives back is what the operation says it gives.
    if (operation.output !== undefined) {
      const problems = schemaProblems(
        schemaValidator(operation.output),
        ask.sample.body,
      );
      if (problems.length > 0)
        throw new Error(
          `The sample of the ask for ${operation.id} is not what it gives: ${problems.map((one) => `${one.at} ${one.problem}`).join("; ")}`,
        );
    }
  }
  return provider;
}

/**
 * Fast compilation path for definitions that already passed full validation (`providers/check.ts`).
 * Performs the exact same structural normalization (hosts, lower-case headers, auth defaults,
 * composed failure/usage/cost rules, operation ids and keys) without repeating static validation.
 */
function compileTrustedProvider(given: ProviderDefinition): Provider {
  const decodedProvider = decodeProviderId(given.name);
  if (Result.isFailure(decodedProvider))
    throw new Error("Invalid provider or operation name");
  const providerName = decodedProvider.success;
  const hosts = given.hosts.map(canonicalBaseUrl);
  const defaultBaseUrl = hosts[0];
  if (defaultBaseUrl === undefined)
    throw new Error("Provider must have nonempty, distinct hosts");
  const baseHeaders = lowerHeaders(given.headers);
  const hasBaseHeaders = Object.keys(baseHeaders).length > 0;
  const auth = normalizeTrustedAuth(given.auth);
  const providerFailure = given.failure;
  const providerUsage = given.usage;
  const providerCost = given.cost;
  const providerAnonymous = given.anonymous;

  const rawOps = given.operations;
  const unidentified = new Array<Operation>(rawOps.length);
  for (let i = 0; i < rawOps.length; i++) {
    const operation = rawOps[i] as OperationDefinition;
    const baseUrl =
      operation.request.baseUrl === undefined
        ? defaultBaseUrl
        : canonicalBaseUrl(operation.request.baseUrl);
    const {
      usage: operationUsage,
      cost: operationCost,
      failure: own,
      ...rest
    } = operation;
    const failure: FailureRule | undefined =
      own === undefined
        ? providerFailure
        : providerFailure === undefined
          ? own
          : (answered) => own(answered) ?? providerFailure(answered);
    const opHeaders = operation.request.headers;
    const headers =
      opHeaders === undefined
        ? hasBaseHeaders
          ? { ...baseHeaders }
          : EMPTY_HEADERS
        : hasBaseHeaders
          ? { ...baseHeaders, ...lowerHeaders(opHeaders) }
          : lowerHeaders(opHeaders);
    const anonymous = operation.anonymous ?? providerAnonymous ?? false;
    let usage: ResolvedUsage | undefined;
    if (
      !anonymous &&
      (operationUsage !== undefined || providerUsage !== undefined)
    ) {
      const called = operationUsage?.called ?? providerUsage?.called;
      const meters =
        operationUsage?.meters ?? providerUsage?.meters ?? EMPTY_METERS;
      usage = called === undefined ? { meters } : { called, meters };
    }
    const cost = anonymous ? undefined : (operationCost ?? providerCost);
    unidentified[i] = {
      ...rest,
      input: operation.input ?? NO_INPUT,
      id: addressOf(baseUrl, operation.request.path),
      key: "",
      provider: providerName,
      ...(failure === undefined ? {} : { failure }),
      ...(usage === undefined ? {} : { usage }),
      ...(cost === undefined ? {} : { cost }),
      request: {
        ...operation.request,
        baseUrl,
        headers,
      },
    };
  }
  const operations = identified(unidentified, true);
  return {
    name: providerName,
    ...(given.meta === undefined ? {} : { meta: given.meta }),
    hosts,
    ...(auth === undefined ? {} : { auth }),
    ...(providerAnonymous === undefined
      ? {}
      : { anonymous: providerAnonymous }),
    operations,
  };
}

const EMPTY_HEADERS: Readonly<Record<string, string>> = Object.freeze({});
const EMPTY_METERS: Readonly<Record<string, never>> = Object.freeze({});

function lowerHeaders(
  headers: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  if (headers === undefined) return {};
  const out: Record<string, string> = {};
  for (const key in headers) {
    if (Object.hasOwn(headers, key)) {
      out[key.toLowerCase()] = headers[key] as string;
    }
  }
  return out;
}

function normalizeTrustedAuth(
  auth: AuthDefinition | undefined,
): ProviderAuth | undefined {
  if (auth === undefined) return undefined;
  const hostFields = new Set<string>();
  for (const injection of auth.inject ?? []) {
    if (injection.in === "host") {
      for (const match of injection.value.matchAll(/\{([^{}]*)\}/g)) {
        if (match[1] !== undefined) hostFields.add(match[1]);
      }
    }
  }
  if (auth.tokenExchange?.hostPrefix !== undefined) {
    for (const match of auth.tokenExchange.hostPrefix.matchAll(
      /\{([^{}]*)\}/g,
    )) {
      if (match[1] !== undefined) hostFields.add(match[1]);
    }
  }
  const routeField = auth.tokenExchange?.urlBy?.field;
  const routed = (name: string) => hostFields.has(name) || name === routeField;
  const fields = (auth.fields ?? ["key"]).map((raw) => {
    if (typeof raw === "string") return { name: raw, secret: !routed(raw) };
    return {
      name: raw.name,
      secret: raw.secret ?? !routed(raw.name),
      ...(raw.label === undefined ? {} : { label: raw.label }),
      ...(raw.placeholder === undefined
        ? {}
        : { placeholder: raw.placeholder }),
      ...(raw.options === undefined ? {} : { options: raw.options }),
    };
  });
  const tokenExchange: ProviderTokenExchange | undefined =
    auth.tokenExchange === undefined
      ? undefined
      : {
          url: auth.tokenExchange.url,
          ...(auth.tokenExchange.hostPrefix === undefined
            ? {}
            : { hostPrefix: auth.tokenExchange.hostPrefix }),
          ...(auth.tokenExchange.urlBy === undefined
            ? {}
            : { urlBy: auth.tokenExchange.urlBy }),
          method: auth.tokenExchange.method ?? "POST",
          format: auth.tokenExchange.format ?? "form",
          query: { ...(auth.tokenExchange.query ?? {}) },
          body: { ...(auth.tokenExchange.body ?? {}) },
          ...(auth.tokenExchange.basicAuth === undefined
            ? {}
            : { basicAuth: { ...auth.tokenExchange.basicAuth } }),
          headers: { ...(auth.tokenExchange.headers ?? {}) },
          tokenField: auth.tokenExchange.tokenField ?? "key",
          extract: auth.tokenExchange.extract,
        };
  const oauth: ProviderOAuth | undefined =
    auth.oauth === undefined
      ? undefined
      : {
          app: auth.oauth.app,
          authorizeUrl: auth.oauth.authorizeUrl,
          tokenUrl: auth.oauth.tokenUrl,
          ...(auth.oauth.refreshUrl === undefined
            ? {}
            : { refreshUrl: auth.oauth.refreshUrl }),
          scopes: [...auth.oauth.scopes],
          scopeSeparator: auth.oauth.scopeSeparator ?? " ",
          authorizeParams: auth.oauth.authorizeParams ?? {},
          appFields: [...(auth.oauth.appFields ?? [])],
          pkce: auth.oauth.pkce ?? true,
          clientAuth: auth.oauth.clientAuth ?? "body",
          tokenFormat: auth.oauth.tokenFormat ?? "form",
          clientOwnership: auth.oauth.clientOwnership ?? "deployment",
          allowApiKey: auth.oauth.allowApiKey ?? false,
          ...(auth.oauth.inject === undefined
            ? {}
            : { inject: auth.oauth.inject }),
          ...(auth.oauth.extractTokens === undefined
            ? {}
            : { extractTokens: auth.oauth.extractTokens }),
          account: auth.oauth.account,
        };
  return {
    fields,
    ...(auth.inject === undefined ? {} : { inject: auth.inject }),
    ...(tokenExchange === undefined ? {} : { tokenExchange }),
    ...(oauth === undefined ? {} : { oauth }),
  };
}

/** A rule of a definition is its code. */
export function checkRule(rule: unknown, what: string): void {
  if (rule !== undefined && typeof rule !== "function")
    throw new Error(`${what} is a function`);
}

function normalizeHeaders(
  headers: Readonly<Record<string, string>>,
): Record<string, string> {
  const seen = new Set<string>();
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => {
      if (
        !isHeaderName(key) ||
        typeof value !== "string" ||
        !isHeaderValue(value)
      )
        throw new Error("Invalid request header");
      const lower = key.toLowerCase();
      unique(seen, lower, "header");
      return [lower, value];
    }),
  );
}
function checkOperation(operation: Operation): void {
  const { request } = operation;
  scopes(operation.scopes);
  if (
    !["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].includes(
      request.method,
    )
  )
    throw new Error("Invalid HTTP method");
  if (!isSafePath(request.path)) throw new Error("Invalid operation path");
  const rawParts = request.path.slice(1).split("/");
  for (const [i, part] of pathParts(request.path).entries()) {
    const placeholder = placeholderOf(part);
    if (
      (placeholder === undefined || rawParts[i] !== part) &&
      /[{}]/.test(part)
    )
      throw new Error(
        "Path placeholders must occupy a complete segment, with at most a literal extension after it",
      );
  }
  if (
    request.bodyEncoding !== undefined &&
    request.bodyEncoding !== "json" &&
    request.bodyEncoding !== "form"
  )
    throw new Error('request.bodyEncoding must be "json" or "form"');
  if (
    request.bodyEncoding === "form" &&
    (request.graphql !== undefined || request.jsonrpc !== undefined)
  )
    throw new Error("GraphQL and JSON-RPC operations must use JSON bodies");
  if (request.graphql !== undefined) checkGraphql(operation);
  if (request.jsonrpc !== undefined) checkJsonrpc(operation);
  checkInput(operation);
  if (request.query !== undefined) checkFixedQuery(operation);
}
/** Where an operation is: its base URL without the scheme, and its path template. */
function addressOf(baseUrl: string, path: string): string {
  const host = baseUrl.startsWith("https://") ? baseUrl.slice(8) : baseUrl;
  return `${host}${path}`;
}

/**
 * The operations with their ids, which are their addresses (§4.2). Where operations share an
 * address, the fixed query parameters that tell one apart are part of its id, as the provider
 * writes them; a GraphQL field, by its schema coordinate such as `Query.project`, and a JSON-RPC
 * method are named after a `:`. The method is beside the id, and the two together are the
 * operation's key, which no other operation of the provider has.
 */
function identified(
  operations: readonly Operation[],
  trusted = false,
): Operation[] {
  const shared = new Map<string, number>();
  for (let i = 0; i < operations.length; i++) {
    const id = (operations[i] as Operation).id;
    shared.set(id, (shared.get(id) ?? 0) + 1);
  }
  const out = new Array<Operation>(operations.length);
  for (let i = 0; i < operations.length; i++) {
    const operation = operations[i] as Operation;
    const { request } = operation;
    // A GraphQL field is named by its schema coordinate, since a query and a mutation can share
    // a name; its kind is its effect, which compiling holds to its documents.
    const action =
      request.graphql !== undefined
        ? `${operation.effect === "write" ? "Mutation" : "Query"}.${request.graphql.field}`
        : request.jsonrpc?.method;
    let id: string;
    if (action !== undefined) {
      id = `${operation.id}:${action}`;
    } else if (
      request.query !== undefined &&
      (shared.get(operation.id) ?? 0) > 1
    ) {
      const fixed = Object.entries(request.query);
      id =
        fixed.length > 0
          ? `${operation.id}?${fixed.map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join("&")}`
          : operation.id;
    } else {
      id = operation.id;
    }
    if (!trusted && /[\s\p{Cc}]/u.test(id))
      throw new Error(`The id of ${operation.name} has a space`);
    out[i] = { ...operation, id, key: `${request.method} ${id}` };
  }
  return out;
}

/** The input of an operation that takes no parameters. */
const NO_INPUT: InputSchema = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

/**
 * An operation's input is its request's parameters, by where they go. The path has exactly the
 * placeholders of the address, each required. A query or header parameter that the schema does not
 * describe is sent as written, so those parts do not refuse one; a body refuses what the provider
 * says it refuses.
 */
function checkInput(operation: Operation): void {
  const { input, request } = operation;
  const what = `The input of ${operation.id}`;
  if (
    !isObjectSchema(input) ||
    input.additionalProperties !== false ||
    Object.keys(input.properties).some(
      (part) => !(INPUT_PARTS as readonly string[]).includes(part),
    )
  )
    throw new Error(
      `${what} is an object schema of path, query, headers and body, and no other`,
    );
  const required = (input.required ?? []) as readonly Json[];
  if (
    !Array.isArray(required) ||
    required.some(
      (part) =>
        typeof part !== "string" || !Object.hasOwn(input.properties, part),
    )
  )
    throw new Error(`${what} requires only parts it has`);
  const placeholders = pathParts(request.path).flatMap((part) => {
    const placeholder = placeholderOf(part);
    return placeholder === undefined ? [] : [placeholder.name];
  });
  const { path, query, headers, body } = input.properties;
  if (placeholders.length === 0) {
    if (path !== undefined)
      throw new Error(`${what} has a path, and the address has no placeholder`);
  } else if (
    !isObjectSchema(path) ||
    path.additionalProperties !== false ||
    !required.includes("path") ||
    Object.keys(path.properties).sort().join() !==
      [...placeholders].sort().join() ||
    !placeholders.every((name) =>
      (path.required as readonly Json[] | undefined)?.includes(name),
    )
  )
    throw new Error(
      `${what} has a path of the placeholders of its address, ${placeholders.join(", ")}, each required`,
    );
  for (const [part, schema] of [
    ["query", query],
    ["headers", headers],
  ] as const) {
    if (schema === undefined) continue;
    if (!isObjectSchema(schema) || schema.additionalProperties === false)
      throw new Error(
        `${what} has a ${part} that is an object schema, which does not refuse a parameter it does not describe`,
      );
  }
  if (isObjectSchema(headers))
    for (const name of Object.keys(headers.properties))
      if (name !== name.toLowerCase() || !isHeaderName(name))
        throw new Error(
          `${what} has a header ${name}, which is not a lower-case header name`,
        );
  if (body !== undefined) {
    if (request.method === "GET" || request.method === "HEAD")
      throw new Error(`${what} has a body, which a GET or a HEAD cannot carry`);
  }
}

function requires(operation: Operation, part: string): boolean {
  const { required } = operation.input;
  return Array.isArray(required) && required.includes(part);
}

function isObjectSchema(schema: unknown): schema is InputSchema {
  return (
    schema !== null &&
    typeof schema === "object" &&
    !Array.isArray(schema) &&
    (schema as InputSchema).type === "object" &&
    (schema as InputSchema).properties !== null &&
    typeof (schema as InputSchema).properties === "object" &&
    !Array.isArray((schema as InputSchema).properties)
  );
}

function checkFixedQuery(operation: Operation): void {
  const { request } = operation;
  const fixed = request.query;
  if (fixed === null || typeof fixed !== "object" || Array.isArray(fixed))
    throw new Error("query is an object of names and values");
  for (const [name, value] of Object.entries(fixed)) {
    if (name === "" || hasControl(name) || /[&=#]/.test(name))
      throw new Error("A fixed query parameter has a plain name");
    if (typeof value !== "string" || value === "" || hasControl(value))
      throw new Error("A fixed query parameter has a nonempty text value");
  }
  if (request.graphql !== undefined)
    throw new Error("A GraphQL operation has no fixed query parameters");
  if (request.jsonrpc !== undefined)
    throw new Error("A JSON-RPC operation has no fixed query parameters");
}
function checkGraphql(operation: Operation): void {
  const { request } = operation;
  const { graphql } = request;
  if (
    graphql === null ||
    typeof graphql !== "object" ||
    Object.keys(graphql).some((key) => key !== "field") ||
    typeof graphql.field !== "string" ||
    !/^[_A-Za-z][_0-9A-Za-z]*$/.test(graphql.field)
  )
    throw new Error("graphql is an object with the name of its field");
  if (request.method !== "POST")
    throw new Error("A GraphQL operation is sent with POST");
  if (!requires(operation, "body"))
    throw new Error("A GraphQL operation's input has a body");
  // Whether it is a query or a mutation is in its documents, so one has to be given.
  if (operation.examples === undefined)
    throw new Error(`${operation.id} is a GraphQL operation with no example`);
}
/** An example of a GraphQL operation is a document of its field, a mutation for a write. */
function checkGraphqlExample(operation: Operation, body: Json | undefined) {
  const query = (body as { readonly query?: Json } | undefined)?.query;
  const document = readGraphqlDocument(typeof query === "string" ? query : "");
  // A write needs an idempotency key, so a mutation that called itself a read would be sent twice.
  if ((document.kind === "mutation") !== (operation.effect === "write"))
    throw new Error("A GraphQL mutation is a write, and a query is a read");
  if (
    document.fields.length !== 1 ||
    document.fields[0] !== operation.request.graphql?.field
  )
    throw new Error(
      `An example of ${operation.id} selects ${operation.request.graphql?.field} and nothing else`,
    );
}
function checkJsonrpc(operation: Operation): void {
  const { request } = operation;
  const { jsonrpc } = request;
  if (
    jsonrpc === null ||
    typeof jsonrpc !== "object" ||
    Object.keys(jsonrpc).some((key) => key !== "method")
  )
    throw new Error("jsonrpc is an object with its method");
  if (
    typeof jsonrpc.method !== "string" ||
    jsonrpc.method === "" ||
    hasControl(jsonrpc.method)
  )
    throw new Error("A JSON-RPC method is a plain nonempty name");
  if (request.method !== "POST")
    throw new Error("A JSON-RPC operation is sent with POST");
  if (!requires(operation, "body"))
    throw new Error("A JSON-RPC operation's input has a body");
  if (request.graphql !== undefined)
    throw new Error("An operation is a GraphQL document or a JSON-RPC method");
}
function checkRoutes(operations: readonly Operation[]): void {
  const groups = new Map<string, Operation[]>();
  for (const operation of operations) {
    const { request } = operation;
    const route = JSON.stringify([
      request.baseUrl,
      request.method,
      routeShape(request.path),
    ]);
    const group = groups.get(route) ?? [];
    for (const other of group) {
      // GraphQL operations share their endpoint and are told apart by their documents, and
      // JSON-RPC ones by their methods, which no two of an endpoint have alike.
      if (request.graphql !== undefined && other.request.graphql !== undefined)
        continue;
      if (
        request.jsonrpc !== undefined &&
        other.request.jsonrpc !== undefined
      ) {
        if (request.jsonrpc.method === other.request.jsonrpc.method)
          throw new Error("Two operations are the same JSON-RPC method");
        continue;
      }
      const fixedA = Object.entries(request.query ?? {});
      const fixedB = other.request.query ?? {};
      // Told apart when both are chosen by a query parameter and they disagree on one, or when
      // only one is chosen by any, so that the other is what a request without them falls to.
      const chosenA = fixedA.length > 0;
      const chosenB = Object.keys(fixedB).length > 0;
      const apart = fixedA.some(
        ([name, value]) =>
          Object.hasOwn(fixedB, name) && fixedB[name] !== value,
      );
      if (chosenA === chosenB && !apart)
        throw new Error("Ambiguous operation routes");
    }
    group.push(operation);
    groups.set(route, group);
  }
  // A request to a GraphQL or a JSON-RPC endpoint is told apart by its document or its method,
  // not its address, so no other operation may match that address.
  for (const endpoint of operations) {
    if (
      endpoint.request.graphql === undefined &&
      endpoint.request.jsonrpc === undefined
    )
      continue;
    const path = pathParts(endpoint.request.path);
    for (const other of operations) {
      if (
        other.request.graphql !== undefined ||
        other.request.jsonrpc !== undefined ||
        other.request.baseUrl !== endpoint.request.baseUrl ||
        other.request.method !== endpoint.request.method
      )
        continue;
      const pattern = pathParts(other.request.path);
      if (
        pattern.length === path.length &&
        pattern.every((part, i) => segmentFits(part, path[i] ?? ""))
      )
        throw new Error(
          endpoint.request.graphql !== undefined
            ? "A GraphQL endpoint is no other operation's route"
            : "A JSON-RPC endpoint is no other operation's route",
        );
    }
  }
}
// Provider names are kebab-case. Operation names, which are the definition's own keys, may also
// start with a digit and use dots, as names an importer takes from a document can.
const OPERATION_NAME = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
function name(value: string, pattern: RegExp): void {
  if (typeof value !== "string" || !pattern.test(value))
    throw new Error("Invalid provider or operation name");
}
function scopes(value: readonly string[] | undefined): void {
  if (value === undefined) return;
  if (
    !Array.isArray(value) ||
    new Set(value).size !== value.length ||
    value.some(
      (scope) =>
        typeof scope !== "string" || scope === "" || /[\s\p{Cc}]/u.test(scope),
    )
  )
    throw new Error("Invalid operation scopes");
}
function unique(seen: Set<string>, value: string, kind: string): void {
  if (seen.has(value)) throw new Error(`Duplicate ${kind}`);
  seen.add(value);
}

export {
  compileCapability,
  compileTrustedCapability,
} from "./capability";
