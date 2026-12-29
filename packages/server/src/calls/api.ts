import { AccountConnectRequestSchema } from "@duang-ai/api";
import type { TeamActivity } from "@duang-ai/api/management";
import { decodeCallId } from "@duang-ai/engine/ids";
import { parseUsd } from "@duang-ai/engine/money";
import { Result } from "effect";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { validator } from "hono/validator";
import { ConnectionError } from "../connections/error";
import {
  type ConnectionLinkServices,
  openConnectionLink,
} from "../connections/links/link";
import { problemResponse } from "../discovery/api-response";
import { schemaValidator } from "../lib/api-validation";
import { closestIds } from "../lib/closest";
import { errorFields, type ReportFailure } from "../lib/diagnostics";
import type { CallerChecks, CallerEnvironment } from "../teams/caller-api";
import { callResponse, listResponse, refusedResponse } from "./api-response";
import {
  DEFAULT_PAGE,
  decodeCallBody,
  invalidFields,
  listQuery,
  readQuery,
} from "./body";
import type { Callers } from "./caller";
import { callError, ERRORS } from "./error";
import { advancePendingCall } from "./execution/async-task";
import { executeCapabilityCall } from "./execution/capability";
import type { ExecutionServices } from "./execution/contract";
import { dryRunCapabilityCall, dryRunNativeCall } from "./execution/dry-run";
import { executeNativeCall } from "./execution/native";
import { listCalls } from "./list";
import { loadCall, resultOf } from "./read";
import { wantedBy } from "./target";

/** Inputs of operations can be much larger than the management bodies. */
const CALL_BODY_LIMIT = 256 * 1024;

/** The limit of a call that names none: a dollar, until a team can set its own. */
const DEFAULT_MAX_COST = Result.getOrThrow(parseUsd("1"));

/** Default inline wait (seconds) for an asynchronous task on `POST /v1/calls` before yielding `202 pending`. */
export const DEFAULT_ASYNC_WAIT_S = 25;

/** What a call needs of one request. */
export interface CallRouteServices<Tx = unknown> {
  readonly execution: Omit<ExecutionServices<Tx>, "connectAccount">;
  /** Where a call that needs an account sends a member to connect one. */
  readonly links: ConnectionLinkServices;
  /** Who made calls, for the team's people to be told. */
  readonly callers: Callers;
  readonly activity: (teamId: string, at: number) => Promise<TeamActivity>;
}

export function callRoutes<Tx = unknown>(
  { requireKey }: CallerChecks,
  services: (context: Context) => Promise<CallRouteServices<Tx>>,
  options: {
    /** The console's origin, where a connection link's page lives. */
    readonly appOrigin: string;
    /** An absolute HTTPS prefix that names this deployment's problem types. */
    readonly problemBaseUrl: string;
    readonly report: ReportFailure;
  },
): Hono<CallerEnvironment> {
  const { problemBaseUrl } = options;
  // Every answer of this endpoint is a call, as its contract says, even a request that could not
  // be read: an agent decides what to do from `state` and `recovery` alone.
  const unreadable = (detail: string) =>
    refusedResponse(callError("invalid_input"), 400, {
      problemBaseUrl,
      detail,
    });

  const app = new Hono<CallerEnvironment>();
  app.onError((error) => {
    // Hono's own refusal of a body that is not JSON; every other HTTP refusal is someone else's.
    if (error instanceof HTTPException) {
      if (error.res || error.status !== 400) throw error;
      return unreadable("The request body is not valid JSON.");
    }
    options.report("request_failed", errorFields(error));
    return refusedResponse(callError("internal_error"), 500, {
      problemBaseUrl,
    });
  });

  const requireJson = createMiddleware(async (context, next) => {
    if (
      !/^application\/json(?:;|$)/i.test(
        context.req.header("content-type") ?? "",
      )
    )
      return unreadable("The request body must be JSON.");
    await next();
  });
  const limitBody = bodyLimit({
    maxSize: CALL_BODY_LIMIT,
    onError: () =>
      unreadable(
        `The request body is larger than ${CALL_BODY_LIMIT / 1024} KiB.`,
      ),
  });

  app.post(
    "/v1/calls",
    requireKey,
    requireJson,
    limitBody,
    validator("json", (value) => {
      const parsed = decodeCallBody(value);
      if (Result.isSuccess(parsed)) return parsed.success;
      return refusedResponse(
        callError("invalid_input", { fields: invalidFields(parsed.failure) }),
        422,
        { problemBaseUrl },
      );
    }),
    async (context) => {
      const body = context.req.valid("json");
      let maxCost = DEFAULT_MAX_COST;
      if (body.max_cost_usd !== undefined) {
        const parsed = parseUsd(body.max_cost_usd);
        if (Result.isFailure(parsed))
          return refusedResponse(
            callError("invalid_input", {
              fields: [{ at: "/max_cost_usd", problem: "is invalid" }],
            }),
            422,
            { problemBaseUrl },
          );
        maxCost = parsed.success;
      }
      const {
        idempotency_key: bodyIdempotencyKey,
        include,
        wait_s: waitS,
        ...rest
      } = body;
      const headerIdempotencyKey = context.req.header("idempotency-key");
      if (
        headerIdempotencyKey !== undefined &&
        (headerIdempotencyKey.trim() === "" ||
          headerIdempotencyKey.length > 255)
      ) {
        return refusedResponse(
          callError("invalid_input", {
            fields: [
              {
                at: "/idempotency_key",
                problem: "must be non-empty and at most 255 characters",
              },
            ],
          }),
          422,
          { problemBaseUrl },
        );
      }
      if (
        headerIdempotencyKey !== undefined &&
        bodyIdempotencyKey !== undefined &&
        headerIdempotencyKey !== bodyIdempotencyKey
      ) {
        return refusedResponse(
          callError("invalid_input", {
            fields: [
              {
                at: "/idempotency_key",
                problem: "does not match the Idempotency-Key header",
              },
            ],
          }),
          422,
          { problemBaseUrl },
        );
      }
      const idempotencyKey = bodyIdempotencyKey ?? headerIdempotencyKey;
      // Guidance and wait preference control delivery rather than what is asked, so repeating
      // under an idempotency key matches regardless of `next_step` or `wait_s`.
      const kept = include?.filter((one) => one !== "next_step") ?? [];
      const sent = kept.length === 0 ? rest : { ...rest, include: kept };
      const key = context.get("key");
      const { execution, links } = await services(context);
      // A key has no user behind it, so what it asks for is recorded under the key.
      const actor = {
        kind: "key",
        teamId: key.teamId,
        keyId: key.keyId,
      } as const;
      const executing = {
        ...execution,
        async connectAccount(provider: string, connection?: string) {
          const opened = await openConnectionLink(
            links,
            actor,
            provider,
            connection,
            wantedBy(body),
          );
          return {
            url: `${options.appOrigin}/connect/${opened.link.token}`,
            expiresAt: opened.link.expiresAt,
          };
        },
      };
      // Told as of when the call is answered, which is when a link in it is read.
      const guidance = body.include?.includes("next_step")
        ? { guidance: { now: new Date((executing.now ?? Date.now)()) } }
        : {};
      const common = {
        teamId: key.teamId,
        keyId: key.keyId,
        maxCost,
        waitMs: (waitS ?? DEFAULT_ASYNC_WAIT_S) * 1000,
        ...(body.metadata === undefined ? {} : { metadata: body.metadata }),
        ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
        sent,
      };
      const account =
        "account" in body && body.account !== undefined
          ? { account: body.account }
          : {};
      if ("request" in body) {
        const result = await executeNativeCall(executing, {
          ...common,
          ...account,
          request: body.request,
        });
        return callResponse(result, {
          endpoint: "submit",
          problemBaseUrl,
          ...guidance,
        });
      }
      const { routing } = body;
      const result = await executeCapabilityCall(executing, {
        ...common,
        capability: body.capability,
        input: body.input,
        ...(body.cursor === undefined ? {} : { cursor: body.cursor }),
        ...(routing === undefined
          ? {}
          : {
              routing: {
                ...(routing.providers === undefined
                  ? {}
                  : { providers: routing.providers }),
                ...(routing.fallback === undefined
                  ? {}
                  : { fallback: routing.fallback }),
                ...(routing.allow_ignored_filters === undefined
                  ? {}
                  : { allowIgnoredFilters: routing.allow_ignored_filters }),
              },
            }),
        includeData: body.include?.includes("data") ?? false,
      });
      return callResponse(result, {
        endpoint: "submit",
        problemBaseUrl,
        ...guidance,
      });
    },
  );

  app.get(
    "/v1/calls",
    requireKey,
    schemaValidator("query", listQuery, (result) =>
      refusedResponse(
        callError("invalid_input", { fields: invalidFields(result.error) }),
        422,
        { problemBaseUrl },
      ),
    ),
    async (context) => {
      const {
        limit = DEFAULT_PAGE,
        cursor,
        state,
        capability,
        provider,
      } = context.req.valid("query");
      const { execution } = await services(context);
      const filter =
        state === undefined &&
        capability === undefined &&
        provider === undefined
          ? undefined
          : {
              ...(state === undefined ? {} : { state }),
              ...(capability === undefined ? {} : { capability }),
              ...(provider === undefined ? {} : { provider }),
            };
      const listed = await listCalls(
        execution,
        context.get("key").teamId,
        {
          limit,
          ...(cursor === undefined ? {} : { cursor }),
          ...(filter === undefined ? {} : { filter }),
        },
        (execution.now ?? Date.now)(),
      );
      if (listed.kind === "invalid_cursor")
        return refusedResponse(
          callError("invalid_input", {
            fields: [{ at: "/cursor", problem: "is not valid for this team" }],
          }),
          422,
          { problemBaseUrl },
        );
      return listResponse(listed);
    },
  );

  app.get(
    "/v1/calls/:callId",
    requireKey,
    schemaValidator("query", readQuery, (result) =>
      refusedResponse(
        callError("invalid_input", { fields: invalidFields(result.error) }),
        422,
        { problemBaseUrl },
      ),
    ),
    async (context) => {
      const parsedId = decodeCallId(context.req.param("callId"));
      // Another team's call is the same as one that does not exist.
      if (Result.isFailure(parsedId))
        return context.json({ error: "not_found" }, 404);
      const key = context.get("key");
      const { execution, links } = await services(context);
      const now = (execution.now ?? Date.now)();
      const loaded = await loadCall(
        execution,
        key.teamId,
        parsedId.success,
        now,
      );
      if (loaded === undefined)
        return context.json({ error: "not_found" }, 404);
      const result =
        loaded.status.kind === "pending"
          ? await advancePendingCall(
              {
                ...execution,
                async connectAccount(provider: string, connection?: string) {
                  const wanted =
                    loaded.target.kind === "capability"
                      ? loaded.target.capability
                      : `${loaded.target.method} ${loaded.target.url}`;
                  const opened = await openConnectionLink(
                    links,
                    { kind: "key", teamId: key.teamId, keyId: key.keyId },
                    provider,
                    connection,
                    wanted,
                  );
                  return {
                    url: `${options.appOrigin}/connect/${opened.link.token}`,
                    expiresAt: opened.link.expiresAt,
                  };
                },
              },
              loaded,
              now,
            )
          : await resultOf(execution.results, loaded, now);
      if (result === undefined)
        return context.json({ error: "not_found" }, 404);
      return callResponse(result, {
        endpoint: "get",
        problemBaseUrl,
        ...(context.req.valid("query").include === undefined
          ? {}
          : { guidance: { now: new Date((execution.now ?? Date.now)()) } }),
      });
    },
  );

  app.post(
    "/v1/calls/dry-run",
    requireKey,
    requireJson,
    limitBody,
    validator("json", (value) => {
      const parsed = decodeCallBody(value);
      if (Result.isSuccess(parsed)) return parsed.success;
      return refusedResponse(
        callError("invalid_input", { fields: invalidFields(parsed.failure) }),
        422,
        { problemBaseUrl },
      );
    }),
    async (context) => {
      const body = context.req.valid("json");
      let maxCost = DEFAULT_MAX_COST;
      if (body.max_cost_usd !== undefined) {
        const parsed = parseUsd(body.max_cost_usd);
        if (Result.isFailure(parsed))
          return refusedResponse(
            callError("invalid_input", {
              fields: [{ at: "/max_cost_usd", problem: "is invalid" }],
            }),
            422,
            { problemBaseUrl },
          );
        maxCost = parsed.success;
      }
      const headerIdempotencyKey = context.req.header("idempotency-key");
      const idempotencyKey = body.idempotency_key ?? headerIdempotencyKey;
      const key = context.get("key");
      const { execution } = await services(context);
      const outcome =
        "request" in body
          ? await dryRunNativeCall(execution, {
              teamId: key.teamId,
              maxCost,
              ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
              ...(body.account === undefined ? {} : { account: body.account }),
              request: body.request,
            })
          : await dryRunCapabilityCall(execution, {
              teamId: key.teamId,
              maxCost,
              capability: body.capability,
              input: body.input,
              ...(body.cursor === undefined ? {} : { cursor: body.cursor }),
              ...(body.routing === undefined
                ? {}
                : {
                    routing: {
                      ...(body.routing.providers === undefined
                        ? {}
                        : { providers: body.routing.providers }),
                      ...(body.routing.fallback === undefined
                        ? {}
                        : { fallback: body.routing.fallback }),
                      ...(body.routing.allow_ignored_filters === undefined
                        ? {}
                        : {
                            allowIgnoredFilters:
                              body.routing.allow_ignored_filters,
                          }),
                    },
                  }),
            });
      if (outcome.kind === "failed") {
        const rule = ERRORS[outcome.error.code];
        const status = ("http" in rule ? rule.http : 422) as
          | 400
          | 401
          | 402
          | 403
          | 404
          | 409
          | 422
          | 429
          | 500
          | 503
          | 504;
        return refusedResponse(outcome.error, status, { problemBaseUrl });
      }
      return context.json(outcome.result, 200);
    },
  );

  app.post(
    "/v1/accounts/connect",
    requireKey,
    requireJson,
    limitBody,
    schemaValidator("json", AccountConnectRequestSchema, () =>
      problemResponse(
        422,
        "invalid_input",
        "provider must be a lowercase provider name, and repairs (if given) must be a non-empty account id.",
        problemBaseUrl,
      ),
    ),
    async (context) => {
      const { provider, repairs } = context.req.valid("json");
      const key = context.get("key");
      const { execution, links } = await services(context);
      const actor = {
        kind: "key",
        teamId: key.teamId,
        keyId: key.keyId,
      } as const;
      try {
        const opened = await openConnectionLink(
          links,
          actor,
          provider,
          repairs,
        );
        return context.json(
          {
            url: `${options.appOrigin}/connect/${opened.link.token}`,
            provider: opened.provider.name,
            expires_at: new Date(opened.link.expiresAt).toISOString(),
          },
          opened.reused ? 200 : 201,
        );
      } catch (error) {
        if (error instanceof ConnectionError) {
          if (error.code === "not_found") {
            return context.json({ error: "not_found" }, 404);
          }
          if (error.code === "unknown_provider") {
            const inCatalog = execution.catalog.providers.some(
              (one) => one.name === provider,
            );
            if (inCatalog) {
              return problemResponse(
                422,
                "invalid_input",
                `${provider} does not require an account; its operations are free to call directly.`,
                problemBaseUrl,
              );
            }
            const connectable = await links.providers.list(key.teamId);
            const near = closestIds(
              provider,
              connectable.map((one) => one.name),
            );
            return context.json(
              {
                error: "not_found",
                ...(near.length === 0 ? {} : { did_you_mean: near }),
              },
              404,
            );
          }
        }
        throw error;
      }
    },
  );

  return app;
}
