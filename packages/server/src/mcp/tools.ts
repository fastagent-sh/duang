import type { JsonSchemaType } from "@modelcontextprotocol/server";
import { type Components, standalone } from "./schemas";

type Schema = Record<string, unknown>;

/** One request of the public API, which is what a tool does when it is called. */
export interface ApiRequest {
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

/**
 * Whether nothing a tool does changes anything, at duang or at a provider. A tool that may change
 * something also says how: MCP's defaults for the two would hold either way, but a client is told
 * them, not left to assume them.
 */
type Effect =
  | { readonly readOnly: true }
  | {
      readonly readOnly: false;
      /** Whether it may delete or overwrite what is there, not only add to it. */
      readonly destructive: boolean;
      /** Whether the same arguments twice do no more than once, whatever they are. */
      readonly idempotent: boolean;
    };

export type Tool = Effect & {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: JsonSchemaType;
  readonly outputSchema: JsonSchemaType;
  /** Whether what is asked of reaches beyond duang, to a provider. */
  readonly openWorld: boolean;
  /** The request of the API that the arguments of a call stand for. */
  request(args: Readonly<Record<string, unknown>>): ApiRequest;
  /**
   * The request that makes the call again once a person has done what the call `after` ended
   * waiting for. Only a tool that makes calls has it.
   */
  again?(args: Readonly<Record<string, unknown>>, after: string): ApiRequest;
};

/** The parts of the OpenAPI document of the API that the tools are made from. */
export interface Contract {
  readonly components: { readonly schemas: Components };
  readonly paths: Readonly<Record<string, unknown>>;
}

/** What a client is told once, when it connects, about how the tools go together. */
export const INSTRUCTIONS = [
  "duang calls live external data APIs (web search/scraping, news, stocks, crypto, prediction markets, social, ecommerce, SEO, company/people/email, academic, weather) and connected team SaaS apps via five tools: `discover`, `inspect`, `call`, `get_call`, `connect_account`.",
  "Workflow: `discover` (one level at a time) -> `inspect` (check `input_schema`, `access`, `price`, `health`) -> `call` (set `dry_run: true` to pre-flight without running). Prefer capabilities over raw requests. When `access` is `connect_first`/`reconnect_first`, call `connect_account` to get a link for the user before calling.",
  "States: `succeeded` (`output`/`data`), `no_result` (not an error), `needs_user_action` (give `user_action.url` verbatim, wait, then issue a new call; never expose `key_source`), `pending` (wait `poll_after_s`, then poll `get_call`; never re-submit; use `wait_s: 0` for parallel async calls), `failed` (follow `error.recovery`). Follow `next_step.message`.",
  "Pass `idempotency_key` on paid calls (required on writes): same key within 24h deduplicates (`idempotency_conflict`: retry shortly). Never put credentials in `request`. On `outcome_unknown`, check the provider before resending a write.",
].join("\n");

// Flat, zero-$defs output schemas keep tools/list compact for hosts and Code Mode stub generators
// while validating every structured response shape (including ProblemDetails / 404 errors).
const DISCOVER_OUTPUT_SCHEMA: JsonSchemaType = {
  type: "object",
  properties: {
    team: { type: "object" },
    topics: { type: "array" },
    custom_providers: { type: "array" },
    topic: { type: "string" },
    title: { type: "string" },
    summary: { type: "string" },
    capabilities: { type: "array" },
    providers: { type: "array" },
    provider: { type: "object" },
    group: { type: "string" },
    groups: { type: "array" },
    operations: { type: "array" },
    next: { type: ["string", "null"] },
  },
} as JsonSchemaType;

const INSPECT_OUTPUT_SCHEMA: JsonSchemaType = {
  type: "object",
  properties: {
    object: { type: "string", enum: ["capability", "operation"] },
    id: { type: "string" },
    title: { type: "string" },
    summary: { type: "string" },
    input_schema: { type: "object" },
    output_schema: { type: "object" },
    examples: { type: "array" },
    operations: { type: "array" },
    provider: { type: "object" },
    methods: { type: "array" },
    accounts: { type: "array" },
  },
} as JsonSchemaType;

const CALL_RESULT_OUTPUT_SCHEMA: JsonSchemaType = {
  type: "object",
  properties: {
    call_id: { type: "string" },
    state: {
      type: "string",
      enum: [
        "succeeded",
        "no_result",
        "needs_user_action",
        "pending",
        "failed",
      ],
    },
    provider: { type: "string" },
    served_by: { type: "object" },
    output: {},
    data: {},
    http: { type: "object" },
    warnings: { type: "array", items: { type: "object" } },
    next_page: { type: ["object", "null"] },
    next_cursor: { type: ["string", "null"] },
    cost: {
      type: "object",
      properties: {
        charged_usd: { type: "string" },
        reserved_usd: { type: "string" },
        balance_usd: { type: "string" },
      },
    },
    user_action: { type: "object" },
    error: { type: ["object", "string"] },
    next_step: { type: "object" },
  },
} as JsonSchemaType;

const CALL_OUTPUT_SCHEMA: JsonSchemaType = {
  type: "object",
  properties: {
    ...(CALL_RESULT_OUTPUT_SCHEMA.properties as Schema),
    kind: { type: "string", enum: ["capability", "request"] },
    access: { type: "string" },
    estimated_max_cost_usd: { type: "string" },
    needs_user_action: { type: "object" },
  },
} as JsonSchemaType;

const CONNECT_ACCOUNT_OUTPUT_SCHEMA: JsonSchemaType = {
  type: "object",
  properties: {
    url: { type: "string" },
    expires_at: { type: "string" },
    error: { type: ["string", "object"] },
    did_you_mean: { type: "array" },
  },
} as JsonSchemaType;

const PROVIDER_PATTERN_CI = "^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*$";
const INSPECT_ID_PATTERN =
  "^(?:[A-Za-z0-9]+(?:\\.[A-Za-z0-9]+)+|(?:[A-Za-z]+\\s+)?[^\\s/]+/\\S*)$";
const NATIVE_REQUEST_SCHEMA: Schema = {
  type: "object",
  description:
    "Native HTTP request (no credentials; mutually exclusive with `capability`; not both `body` and `body_base64`).",
  properties: {
    method: {
      type: "string",
      enum: ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"],
    },
    url: { type: "string", pattern: "^https://" },
    query: { type: "object", additionalProperties: true },
    headers: {
      type: "object",
      additionalProperties: { type: "string" },
    },
    body: {},
    body_base64: { type: "string" },
  },
  required: ["method", "url"],
  additionalProperties: false,
};

/**
 * The five tools, made from the public contract: input schemas come directly from the contract,
 * while output schemas stay flat so `tools/list` does not bloat client context.
 */
export function tools(contract: Contract): Tool[] {
  const components = contract.components.schemas;
  const parametersOf = (path: string): Schema[] => {
    const operation = contract.paths[path] as
      | { get?: { parameters?: Schema[] } }
      | undefined;
    return operation?.get?.parameters ?? [];
  };
  const object = (properties: Schema, required: string[] = []): Schema => ({
    type: "object",
    properties,
    ...(required.length === 0 ? {} : { required }),
    additionalProperties: false,
  });
  const standaloneOf = (schema: Schema) => standalone(components, schema);

  // A query of the API as the properties of an object, so that they are told as the API tells them.
  const queryProperties = (path: string): Schema =>
    Object.fromEntries(
      parametersOf(path).map((parameter) => [
        String(parameter.name),
        {
          ...(parameter.schema as Schema),
          ...(typeof parameter.description === "string"
            ? { description: parameter.description }
            : {}),
        },
      ]),
    );

  // One object, as a model is given a tool: the two kinds of call (a capability and a request)
  // differ in their fields only by `capability`, `input` and `routing`, or by `request` and
  // `account`, because clients handle a top-level `oneOf` unevenly. The API takes exactly one
  // target, and refuses a field that does not belong to the kind that is asked for.
  const capabilityCall = components.CapabilityCall;
  const nativeCall = components.NativeCall;
  if (capabilityCall === undefined || nativeCall === undefined)
    throw new Error("The contract has no CapabilityCall and NativeCall");
  const connectAccountRequest = components.AccountConnectRequest;
  if (connectAccountRequest === undefined)
    throw new Error("The contract has no AccountConnectRequest");
  const connectAccountProperties = connectAccountRequest.properties as Schema;
  const routingSchema = components.Routing;
  const metadataSchema = components.Metadata;
  const callProperties = {
    ...(capabilityCall.properties as Schema),
    ...(nativeCall.properties as Schema),
    max_cost_usd: {
      anyOf: [
        { type: "string", pattern: "^[0-9]+(?:\\.[0-9]{1,6})?$" },
        { type: "number", minimum: 0 },
      ],
      description: "Max per-page hold in USD (defaults to team limit).",
    },
    idempotency_key: {
      type: "string",
      minLength: 1,
      description:
        "24h dedup key; required on writes. Reuse returns recorded call; use a new key after user action.",
    },
    wait_s: {
      type: "integer",
      minimum: 0,
      maximum: 45,
      description:
        "Inline wait seconds for async calls (0-45, default 25; use 0 to return call_id immediately for parallel async calls).",
    },
    ...(metadataSchema === undefined ? {} : { metadata: metadataSchema }),
    capability: {
      type: "string",
      minLength: 1,
      description:
        "Capability id (e.g. `people.email.find`); use with `input`.",
    },
    input: {
      type: "object",
      additionalProperties: true,
      description: "Capability input from `inspect`.",
    },
    ...(routingSchema === undefined ? {} : { routing: routingSchema }),
    cursor: {
      type: "string",
      minLength: 1,
      description: "`next_cursor` from previous page.",
    },
    // Flat object schema without `allOf`/`not` so MCP hosts render typed fields instead of `unknown`.
    request: NATIVE_REQUEST_SCHEMA,
    account: {
      type: "string",
      minLength: 1,
      description: "Team account id when multiple accounts exist.",
    },
    dry_run: {
      type: "boolean",
      description: "Validate and estimate max cost without running.",
    },
  };

  const discoverProps = queryProperties("/v1/discover");
  const inspectProps = queryProperties("/v1/inspect");
  const connectProps: Schema = {
    ...connectAccountProperties,
    provider: {
      ...(connectAccountProperties.provider as Schema),
      pattern: PROVIDER_PATTERN_CI,
      description: "Provider to connect (e.g. github, linear).",
    },
    repairs: {
      type: "string",
      minLength: 1,
      description: "Existing account id to re-authorize.",
    },
  };

  return [
    {
      name: "discover",
      title: "Find what can be called",
      description:
        "Browse live data APIs (web, news, stocks, crypto, prediction markets, social, ecommerce, SEO, company/people/email) and team apps one level at a time (no search). No args: team/balance and topics. `topic`: capabilities & providers. `provider`: details, accounts, groups/operations. `provider` + `group`: operations. Use `cursor` from `next`.",
      inputSchema: standaloneOf(
        object({
          ...discoverProps,
          topic: {
            ...(discoverProps.topic as Schema),
            description: "Topic to list (not with `provider`).",
          },
          provider: {
            ...(discoverProps.provider as Schema),
            pattern: PROVIDER_PATTERN_CI,
            description: "Provider to inspect.",
          },
          group: {
            ...(discoverProps.group as Schema),
            description: "Group within `provider`.",
          },
          // HTTP query parameters are strings on the wire, while MCP tool arguments are JSON.
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 200,
            default: 50,
            description: "Max operations per page (1-200).",
          },
          cursor: {
            ...(discoverProps.cursor as Schema),
            description: "`next` cursor from previous page.",
          },
        }),
      ),
      outputSchema: DISCOVER_OUTPUT_SCHEMA,
      readOnly: true,
      openWorld: false,
      request: (args) => ({
        method: "GET",
        path: "/v1/discover",
        query: discoverQueryArgs(args),
      }),
    },
    {
      name: "inspect",
      title: "Learn what a capability or an operation takes and gives",
      description:
        "Describe a capability (`people.email.find`) or operation (`api.hunter.io/v2/email-finder`). Capabilities give `input_schema`, `output_schema`, `examples`, `operations[]`. Operations give `methods[]` (filter with `method`) and `accounts`. `access`, `price`, `health` live inside each entry.",
      inputSchema: standaloneOf(
        object(
          {
            ...inspectProps,
            id: {
              ...(inspectProps.id as Schema),
              pattern: INSPECT_ID_PATTERN,
              description:
                "Capability (`people.email.find`) or operation id (`api.hunter.io/v2/email-finder`).",
            },
            // Inline the HTTP method enum so `inspect` stays flat with zero $defs overhead.
            method: {
              type: "string",
              enum: [...INSPECT_HTTP_METHODS],
              description: "Filter operation to one HTTP method.",
            },
          },
          ["id"],
        ),
      ),
      outputSchema: INSPECT_OUTPUT_SCHEMA,
      readOnly: true,
      openWorld: false,
      request: (args) => ({
        method: "GET",
        path: "/v1/inspect",
        query: inspectQueryArgs(args),
      }),
    },
    {
      name: "call",
      title: "Call a capability, or send a request to a provider's API",
      description:
        'Run `capability` + `input` (optional `routing`) or native `request` (no credentials). Use `dry_run: true` to pre-flight, `next_page` as `request`, `next_cursor` as `cursor`, `max_cost_usd` to cap hold, `include: ["data"]` for raw output.',
      inputSchema: standaloneOf(object(callProperties)),
      outputSchema: CALL_OUTPUT_SCHEMA,
      readOnly: false,
      // A request to a provider may delete or overwrite there, and is done once for each time it
      // is sent unless it carries an `idempotency_key`, which a read need not.
      destructive: true,
      idempotent: false,
      openWorld: true,
      request: (args) =>
        args.dry_run === true
          ? {
              method: "POST",
              path: "/v1/calls/dry-run",
              body: withoutDryRun(args),
            }
          : {
              method: "POST",
              path: "/v1/calls",
              body: guided(withoutDryRun(args)),
            },
      // A call that ended waiting for a person never resumes, and its key answers it as it ended:
      // the call is made again under a key of its own, which is the same each time it is sent
      // after the same call, so that sending it twice still does one thing.
      again: (args, after) => {
        const clean = withoutDryRun(args);
        return {
          method: "POST",
          path: "/v1/calls",
          body:
            typeof clean.idempotency_key === "string"
              ? {
                  ...guided(clean),
                  idempotency_key: `${clean.idempotency_key}:${after}`,
                }
              : guided(clean),
        };
      },
    },
    {
      name: "get_call",
      title: "Read a call again",
      description:
        "Poll a `pending` call (wait `poll_after_s` between polls) or read a past call result (kept 24h). `outcome_unknown` stays as it ended.",
      inputSchema: standaloneOf(
        object(
          {
            call_id: {
              type: "string",
              pattern: "^call_.+$",
              description: "Call id.",
            },
          },
          ["call_id"],
        ),
      ),
      outputSchema: CALL_RESULT_OUTPUT_SCHEMA,
      readOnly: true,
      openWorld: false,
      request: (args) => ({
        method: "GET",
        path: `/v1/calls/${encodeURIComponent(String(args.call_id ?? ""))}`,
        query: { include: "next_step" },
      }),
    },
    {
      name: "connect_account",
      title: "Connect an external provider account",
      description:
        "Create a browser link to connect (or repair via `repairs`) a provider account. Give `url` verbatim and wait.",
      inputSchema: standaloneOf(object(connectProps, ["provider"])),
      outputSchema: CONNECT_ACCOUNT_OUTPUT_SCHEMA,
      readOnly: false,
      destructive: false,
      idempotent: true,
      openWorld: false,
      request: (args) => ({
        method: "POST",
        path: "/v1/accounts/connect",
        body: {
          ...(typeof args.provider === "string"
            ? { provider: args.provider.trim().toLowerCase() }
            : { provider: args.provider }),
          ...(typeof args.repairs === "string"
            ? { repairs: args.repairs.trim() }
            : args.repairs !== undefined
              ? { repairs: args.repairs }
              : {}),
        },
      }),
    },
  ];
}

/** A call with what to do about it asked for, besides what it already asks to include. */
function guided(
  args: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const included = Array.isArray(args.include) ? args.include : [];
  return {
    ...args,
    include: [...new Set([...included, "next_step"])],
  };
}

const INSPECT_HTTP_METHODS = new Set([
  "GET",
  "HEAD",
  "OPTIONS",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

function withoutDryRun(
  args: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const { dry_run: _ignored, ...rest } = args;
  return rest;
}

function discoverQueryArgs(
  args: Readonly<Record<string, unknown>>,
): Record<string, string> {
  const query = stringsOf(args, [
    "topic",
    "provider",
    "group",
    "limit",
    "cursor",
  ]);
  if (query.topic !== undefined) query.topic = query.topic.trim().toLowerCase();
  if (query.provider !== undefined)
    query.provider = query.provider.trim().toLowerCase();
  return query;
}

function parseInspectTarget(raw: string): {
  readonly id: string;
  readonly method?: string;
} {
  let id = raw.trim();
  let extractedMethod: string | undefined;
  const methodMatch = /^([A-Za-z]+)\s+(\S+)$/.exec(id);
  const method = methodMatch?.[1];
  const rest = methodMatch?.[2];
  if (
    method !== undefined &&
    rest !== undefined &&
    INSPECT_HTTP_METHODS.has(method.toUpperCase())
  ) {
    extractedMethod = method.toUpperCase();
    id = rest;
  }
  const hadScheme = /^https?:\/\//i.test(id);
  if (hadScheme) id = id.replace(/^https?:\/\//i, "");
  if (hadScheme || id.includes("/")) {
    const cut = id.search(/[?#]/);
    if (cut !== -1) id = id.slice(0, cut);
  } else {
    id = id.toLowerCase();
  }
  return extractedMethod === undefined
    ? { id }
    : { id, method: extractedMethod };
}

function inspectQueryArgs(
  args: Readonly<Record<string, unknown>>,
): Record<string, string> {
  if (typeof args.id !== "string") return stringsOf(args, ["id", "method"]);
  const parsed = parseInspectTarget(args.id);
  const explicitMethod =
    typeof args.method === "string" && args.method.trim() !== ""
      ? args.method.trim().toUpperCase()
      : undefined;
  const method = explicitMethod ?? parsed.method;
  return method === undefined ? { id: parsed.id } : { id: parsed.id, method };
}

function stringsOf(
  args: Readonly<Record<string, unknown>>,
  names: string[],
): Record<string, string> {
  return Object.fromEntries(
    names.flatMap((name) =>
      args[name] === undefined || args[name] === null
        ? []
        : [[name, String(args[name])]],
    ),
  );
}
