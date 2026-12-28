import {
  bearerAuthChallengeResponse,
  type CacheHint,
  type CallToolResult,
  CLIENT_CAPABILITIES_META_KEY,
  type ClientCapabilities,
  createMcpHandler,
  createRequestStateCodec,
  fromJsonSchema,
  type InputRequiredResult,
  inputRequired,
  isLegacyRequest,
  type JsonSchemaType,
  type JsonSchemaValidator,
  type jsonSchemaValidator,
  type McpRequestContext,
  McpServer,
  OAuthError,
  OAuthErrorCode,
  originValidationResponse,
  type RequestStateCodec,
  type ServerContext,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { connectReason } from "../lib/connect-reason";
import { type ApiRequest, INSTRUCTIONS, type Tool } from "./tools";

export interface McpEndpointOptions {
  /** What the server is called, and its version, as it tells a client that connects. */
  readonly name: string;
  readonly version: string;
  readonly tools: readonly Tool[];
  /** Answers one request of the public API; a tool is a request of it made as its caller. */
  readonly forward: (request: Request) => Promise<Response>;
  /** Whether a bearer token is a key that is in force, and whose it is. */
  readonly authenticate: (
    token: string,
    request: Request,
  ) => Promise<{ id: string } | undefined>;
  /**
   * Whether a caller may use a tool once more now. Each use counts, whether or not it is
   * allowed, so that a caller that goes on asking is not let through by asking faster.
   */
  readonly withinLimit: (caller: string, request: Request) => Promise<boolean>;
  /**
   * Whether the link of a user action is kept from what answers this request. A deployment may be
   * listed where a client does not allow some kind of link (one to a purchase, for instance); the
   * call then ends as an error that says what it needs, with no link in the answer and none for
   * the client to open. Nothing is withheld unless this is given.
   */
  readonly withholdLink?: (
    request: Request,
    action: { readonly kind: string },
  ) => boolean;
  /** The time, in milliseconds, that a link's expiry is read against; the clock unless given. */
  readonly now?: () => number;
  /** The deployment's secret, from which the endpoint makes the key it signs `requestState` with. */
  readonly secret: string;
  /** The hostnames a browser may call from; a request that carries no origin is not one. */
  readonly origins: readonly string[];
  /** Where a client that has no access learns whom to ask for it, and for what. */
  readonly authorization: {
    /** The address of the document that names the authorization server (RFC 9728). */
    readonly resourceMetadataUrl: string;
    readonly scopes: readonly string[];
  };
}

/** An MCP server over HTTP, which is a function of a request, like every other route. */
export interface McpEndpoint {
  readonly fetch: (request: Request) => Promise<Response>;
}

// What a tool is given is checked by the API it stands for, which answers a fault as the contract
// says it does (what is wrong, and where), and not by a second check that says it another way.
const unchecked: jsonSchemaValidator = {
  getValidator<T>(_schema: JsonSchemaType): JsonSchemaValidator<T> {
    return (input) => ({
      valid: true,
      data: input as T,
      errorMessage: undefined,
    });
  },
};

const BEARER = /^Bearer (\S+)$/i;

// The tools and the instructions change only when the server does, and are the same for every
// caller: a client, or a cache between it and the server, may keep them for an hour.
const UNCHANGING: CacheHint = { ttlMs: 60 * 60 * 1000, cacheScope: "public" };

/** The name the link a person must open goes by, in a request for input and in its answer. */
const USER_ACTION = "user_action";

/**
 * What a client that opened a link for a person sends back, so that the call is made again: the
 * call that ended waiting, the caller it was made for, and a digest of its arguments. It is signed
 * here, so a client cannot change it, and lasts as long as a person may take over a link.
 */
interface UserActionState {
  readonly caller: string;
  readonly call: string;
  readonly args: string;
}
const STATE_TTL_SECONDS = 60 * 60;

export function createMcpEndpoint(options: McpEndpointOptions): McpEndpoint {
  const clock = () => new Date(options.now?.() ?? Date.now());
  // Each tool's schemas are made once: they are the same for every request.
  const registered = options.tools.map((tool) => ({
    tool,
    config: {
      title: tool.title,
      description: tool.description,
      inputSchema: fromJsonSchema<Record<string, unknown>>(
        tool.inputSchema,
        unchecked,
      ),
      outputSchema: fromJsonSchema<Record<string, unknown>>(
        tool.outputSchema,
        unchecked,
      ),
      annotations: {
        readOnlyHint: tool.readOnly,
        // Said for a read too, as `false`: a client that lists tools by what they may delete
        // otherwise has to know the default of a hint that does not apply.
        destructiveHint: tool.readOnly ? false : tool.destructive,
        ...(tool.readOnly ? {} : { idempotentHint: tool.idempotent }),
        openWorldHint: tool.openWorld,
      },
    },
  }));
  let codec: Promise<RequestStateCodec<UserActionState>> | undefined;
  const states = () => {
    codec ??= stateKey(options.secret).then((key) =>
      createRequestStateCodec<UserActionState>({
        key,
        ttlSeconds: STATE_TTL_SECONDS,
      }),
    );
    return codec;
  };

  const build = ({ authInfo, requestInfo }: McpRequestContext) => {
    const server = new McpServer(
      { name: options.name, version: options.version },
      {
        instructions: INSTRUCTIONS,
        // The tools are the same for every request: there is nothing to tell a client has changed.
        capabilities: { tools: { listChanged: false } },
        cacheHints: { "tools/list": UNCHANGING, "server/discover": UNCHANGING },
        // A state that was not signed here, has expired or was altered is refused before a tool runs.
        requestState: {
          verify: async (state, ctx) => (await states()).verify(state, ctx),
        },
        // A 2025 client is answered with one JSON body and nothing kept, so the server cannot ask
        // it anything in between: a tool that would is a mistake, and says so.
        inputRequired: { legacyShim: false },
      },
    );
    const origin =
      requestInfo === undefined ? undefined : new URL(requestInfo.url).origin;

    async function send(token: string, asked: ApiRequest): Promise<Response> {
      if (origin === undefined)
        throw new Error("A tool is called with the request known");
      const { method, path, query, body } = asked;
      const url = new URL(path, origin);
      for (const [name, value] of Object.entries(query ?? {}))
        url.searchParams.set(name, value);
      return options.forward(
        new Request(url, {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            accept: "application/json",
            ...(body === undefined
              ? {}
              : { "content-type": "application/json" }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    }

    for (const { tool, config } of registered)
      server.registerTool(
        tool.name,
        config,
        async (
          args: Record<string, unknown>,
          ctx: ServerContext,
        ): Promise<CallToolResult | InputRequiredResult> => {
          if (authInfo === undefined || requestInfo === undefined)
            throw new Error("A tool is called with the caller known");
          const caller = authInfo.clientId;
          if (!(await options.withinLimit(caller, requestInfo)))
            return tooOften();
          const withhold = (kind: string) =>
            options.withholdLink?.(requestInfo, { kind }) === true;
          // Enforce link-withholding policy before creating a connect link via `connect_account`.
          if (tool.name === "connect_account" && withhold("connect_account"))
            return refused(neededWithoutLink("connect_account", args.provider));
          const again = tool.again;
          if (again === undefined || args.dry_run === true)
            return answerOf(
              await send(authInfo.token, tool.request(args)),
              withhold,
            );

          const asked = await digestOf(tool.name, args);
          const previous = ctx.mcpReq.requestState<UserActionState>();
          let request = tool.request(args);
          if (previous !== undefined) {
            if (previous.caller !== caller || previous.args !== asked)
              return refused(
                "The requestState was given for another call. Send the call again without it.",
              );
            const answer = ctx.mcpReq.inputResponses?.[USER_ACTION] as
              | { action?: unknown }
              | undefined;
            // A person who did not open the link has done nothing: the call stays as it ended,
            // and is read again, not made again.
            if (answer?.action !== "accept")
              return answerOf(
                await send(authInfo.token, {
                  method: "GET",
                  path: `/v1/calls/${encodeURIComponent(previous.call)}`,
                  query: { include: "next_step" },
                }),
                withhold,
              );
            request = again(args, previous.call);
          }
          const response = await send(authInfo.token, request);
          const waiting = await waitingOf(
            response.clone(),
            options.name,
            clock,
          );
          if (
            waiting === undefined ||
            !opensLinks(ctx) ||
            (typeof waiting.kind === "string" && withhold(waiting.kind))
          )
            return answerOf(response, withhold);
          // The client opens the link for the person and sends the call again, which is made again
          // then. Until the person has done what the link asks, it ends waiting once more, and the
          // client is asked once more.
          return inputRequired({
            inputRequests: {
              [USER_ACTION]: inputRequired.elicitUrl({
                message: waiting.message,
                url: waiting.url,
              }),
            },
            requestState: await (await states()).mint({
              caller,
              call: waiting.call,
              args: asked,
            }),
          });
        },
      );
    return server;
  };

  // Every answer is one JSON body, made once the tool has run, and not a stream that goes on
  // after the response has been handed over: whatever a request holds (a connection to the
  // database) is released when its response is, and a stream that is still being written would
  // run on without it.
  // A tool sends nothing before its result, so the modern revision answers with one JSON body too.
  const modern = createMcpHandler(build, { legacy: "reject" });
  // The clients of the 2025 revisions, which is what most of them speak today.
  async function legacy(
    request: Request,
    authInfo: NonNullable<McpRequestContext["authInfo"]>,
  ): Promise<Response> {
    // Nothing is kept between requests, so there is no stream to open and no session to end.
    if (request.method !== "POST")
      return Response.json(
        {
          jsonrpc: "2.0",
          error: { code: -32000, message: "Method not allowed." },
          id: null,
        },
        { status: 405, headers: { allow: "POST" } },
      );
    const server = build({ era: "legacy", authInfo, requestInfo: request });
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      return await transport.handleRequest(request, { authInfo });
    } finally {
      await server.close();
    }
  }

  return {
    async fetch(request) {
      const refused = originValidationResponse(request, [...options.origins]);
      if (refused !== undefined) return refused;
      const token = BEARER.exec(
        request.headers.get("authorization") ?? "",
      )?.[1];
      const caller =
        token === undefined
          ? undefined
          : await options.authenticate(token, request);
      if (token === undefined || caller === undefined)
        return bearerAuthChallengeResponse(
          new OAuthError(
            OAuthErrorCode.InvalidToken,
            "Send a team key or an access token as `Authorization: Bearer <token>`.",
          ),
          {
            resourceMetadataUrl: options.authorization.resourceMetadataUrl,
            requiredScopes: [...options.authorization.scopes],
          },
        );
      // No scopes and no expiry: what is held is all or nothing, and the API that is asked next says
      // when it is no longer in force.
      const authInfo = { token, clientId: caller.id, scopes: [] };
      return (await isLegacyRequest(request))
        ? legacy(request, authInfo)
        : modern.fetch(request, { authInfo });
    },
  };
}

/** Whether the client said, on this request, that it can open a link for a person. */
function opensLinks(ctx: ServerContext): boolean {
  const envelope = ctx.mcpReq.envelope as
    | Readonly<Record<string, unknown>>
    | undefined;
  const capabilities = envelope?.[CLIENT_CAPABILITIES_META_KEY] as
    | ClientCapabilities
    | undefined;
  return capabilities?.elicitation?.url !== undefined;
}

/** A call that ended waiting for a person: which one, the link, and what to tell the person. */
async function waitingOf(
  response: Response,
  product: string,
  now: () => Date,
): Promise<
  { call: string; url: string; message: string; kind: unknown } | undefined
> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return undefined;
  }
  const { state, call_id, user_action } = (body ?? {}) as {
    state?: unknown;
    call_id?: unknown;
    user_action?: {
      kind?: unknown;
      url?: unknown;
      provider?: unknown;
      reason?: unknown;
      expires_at?: unknown;
    };
  };
  if (
    state !== "needs_user_action" ||
    typeof call_id !== "string" ||
    typeof user_action?.url !== "string"
  )
    return undefined;
  // A repeated call is answered with the call as it ended, whose link may have run out since. A
  // client does not open it for a person: the answer says that it has, and what to do.
  if (lapsed(user_action.expires_at, now)) return undefined;
  const message =
    user_action.kind === "connect_account" &&
    typeof user_action.provider === "string"
      ? `${connectWhy(user_action.provider, user_action.reason)} in ${product}, then come back to continue.`
      : user_action.kind === "top_up"
        ? `Add funds to your team in ${product}, then come back to continue.`
        : `Finish what this page of ${product} asks, then come back to continue.`;
  return {
    call: call_id,
    url: user_action.url,
    message,
    kind: user_action.kind,
  };
}

/** What a person is asked to do for a provider the team has to connect, and why when it has connected one. */
function connectWhy(provider: string, reason: unknown): string {
  return reason === undefined || connectReason(provider, reason) === ""
    ? `Connect ${provider} to your team`
    : `${connectReason(provider, reason)} ${connectAction(reason, provider)}`;
}

/** What the person is asked to do about it. */
function connectAction(reason: unknown, provider: string): string {
  return reason === "missing_scopes"
    ? `Connect ${provider} to your team again, granting all it asks for`
    : reason === "credential_refused"
      ? `Connect a working key to your team`
      : `Connect ${provider} to your team again`;
}

/** What a call needs, said without the link a deployment keeps back. */
function neededWithoutLink(kind: string, provider: unknown): string {
  if (kind === "top_up")
    return "The team's balance is not enough for this call.";
  if (kind === "connect_account" && typeof provider === "string")
    return `The team has not connected ${provider}, which this call needs.`;
  return "This call needs something a person has to do, and its link is not available here.";
}

function tooOften(): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: "Too many tool calls from this key in the last minute. Wait a minute, then make the call again.",
      },
    ],
    isError: true,
  };
}

function refused(text: string): CallToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

/** A key of its own for signing `requestState`, so that nothing else signed with the secret passes for one. */
async function stateKey(secret: string): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    "HKDF",
    false,
    ["deriveBits"],
  );
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: new Uint8Array(),
        info: new TextEncoder().encode("duang mcp requestState"),
      },
      base,
      256,
    ),
  );
}

/** A digest of a tool's arguments that does not depend on the order their keys were written in. */
async function digestOf(
  tool: string,
  args: Readonly<Record<string, unknown>>,
): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${tool}\0${canonical(args)}`),
  );
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = value as Readonly<Record<string, unknown>>;
    return `{${Object.keys(entries)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(entries[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Whether a link's time has run out. A time that is not given or not read is not a link that has. */
function lapsed(expiresAt: unknown, now: () => Date) {
  if (typeof expiresAt !== "string") return false;
  const at = Date.parse(expiresAt);
  return !Number.isNaN(at) && at <= now().getTime();
}

/**
 * What the API answered, as a tool result: the same JSON twice, as structured content and as text,
 * and an error only when the call failed. A call that needs a person is not an error: it is an
 * answer that says what to do, in its `next_step`, which the tools ask for.
 */
export async function answerOf(
  response: Response,
  withholds: (kind: string) => boolean = () => false,
): Promise<CallToolResult> {
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  const structured =
    typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : undefined;
  const state = structured?.state;
  // The deployment does not show the link of what the call waits for here: the answer says what
  // it needs, with no link and no call to read again.
  const action = structured?.user_action as
    | {
        kind?: unknown;
        provider?: unknown;
        reason?: unknown;
        expires_at?: unknown;
      }
    | undefined;
  if (
    state === "needs_user_action" &&
    typeof action?.kind === "string" &&
    withholds(action.kind)
  )
    return refused(neededWithoutLink(action.kind, action.provider));
  const failed =
    state === "failed" || (!response.ok && state !== "needs_user_action");
  // MCP SDK skips outputSchema validation when `isError: true`, so omit duplicate structuredContent on failures.
  return {
    content: [
      { type: "text", text: structured ? JSON.stringify(structured) : text },
    ],
    ...(structured === undefined || failed
      ? {}
      : { structuredContent: structured }),
    ...(failed ? { isError: true } : {}),
  };
}

export type { JsonSchemaType };
