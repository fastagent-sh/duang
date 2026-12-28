import type { CallProblem } from "@duang-ai/api";
import { newCallId } from "@duang-ai/engine/ids";
import type { Caller } from "./caller";
import { type CallError, ERRORS, USER_ACTION_HTTP } from "./error";
import { nextStepOf } from "./guidance";
import type { Listed } from "./list";
import type { CallResult } from "./result";
import {
  serializeCall,
  serializeCaller,
  serializeError,
  serializeSummary,
  timestamp,
} from "./serialize";

export interface ProblemOptions {
  /** Absolute HTTPS prefix for RFC 9457 problem types, owned by this deployment. */
  readonly problemBaseUrl: string;
  /** Trusted explanatory text, never a raw supplier or infrastructure error. */
  readonly detail?: string;
}

export interface CallResponseOptions extends ProblemOptions {
  /** Which endpoint answers: submitting a call, or reading one. */
  readonly endpoint: "submit" | "get";
  /** When the answer is given, if the caller asked for guidance (`include: ["next_step"]`). */
  readonly guidance?: { readonly now: Date };
}

/** A recorded failure is still a successful read; native supplier statuses never set duang's status. */
export function callResponse(
  result: CallResult,
  options: CallResponseOptions,
): Response {
  if (options.endpoint === "get") return readResponse(result, options.guidance);
  const body = guided(serializeCall(result), options.guidance);
  const headers = callHeaders(result);
  if (body.state === "pending") {
    headers.set("location", `/v1/calls/${encodeURIComponent(body.call_id)}`);
    return Response.json(body, { status: 202, headers });
  }
  if (body.state === "succeeded" || body.state === "no_result")
    return Response.json(body, { headers });
  if (body.state === "needs_user_action")
    return problemResponse(
      body,
      USER_ACTION_HTTP[body.user_action.kind],
      body.user_action.kind,
      headers,
      options,
    );
  return problemResponse(
    body,
    errorStatus(body.error.code),
    body.error.code,
    headers,
    options,
  );
}

/** A call that is read: whatever became of it is a good answer. */
export function readResponse(
  result: CallResult,
  guidance?: { readonly now: Date },
): Response {
  return Response.json(guided(serializeCall(result), guidance), {
    headers: callHeaders(result),
  });
}

/** The answer with what to do about it, when the caller asked and there is something to say. */
function guided<Answer extends { readonly state: string }>(
  answer: Answer,
  guidance: { readonly now: Date } | undefined,
): Answer {
  const next =
    guidance === undefined ? undefined : nextStepOf(answer, guidance.now);
  return next === undefined ? answer : { ...answer, next_step: next };
}

/** When a call was received and when it ended, which a key's answer does not say. */
export interface CallTimes {
  readonly createdAt: number;
  /** Not yet, while the call is still being carried out. */
  readonly finishedAt: number | undefined;
}

/**
 * A call as its team's people read it: the answer a key is given, and when it happened, which the
 * history of calls says of each one.
 */
export function detailResponse(
  result: CallResult,
  times: CallTimes,
  caller: Caller,
): Response {
  return Response.json(
    {
      result: serializeCall(result),
      caller: serializeCaller(caller),
      created_at: timestamp(times.createdAt),
      ...(times.finishedAt === undefined
        ? {}
        : { finished_at: timestamp(times.finishedAt) }),
    },
    { headers: callHeaders(result) },
  );
}

function callHeaders(result: CallResult): Headers {
  const headers = baseHeaders();
  headers.set("x-request-id", result.callId);
  if (result.state === "pending")
    headers.set("retry-after", String(Math.ceil(result.pollAfterS)));
  else if (result.state === "failed" && result.error.retryAfterS !== undefined)
    headers.set("retry-after", String(Math.ceil(result.error.retryAfterS)));
  return headers;
}

/** A page of calls: a key's, as it is, or the team's, each told with who made it. */
export function listResponse(
  page: Extract<Listed, { kind: "listed" }>,
  callers?: ReadonlyMap<string, Caller>,
): Response {
  return Response.json(
    {
      calls: page.calls.map((summary) => {
        const caller = callers?.get(summary.keyId);
        return caller === undefined
          ? serializeSummary(summary)
          : { ...serializeSummary(summary), caller: serializeCaller(caller) };
      }),
      next: page.next,
    },
    { headers: baseHeaders() },
  );
}

/**
 * A request refused before its call could be recorded, because what it asks for could not be
 * read. It still names a call, which nothing stores, and echoes no target.
 */
export function refusedResponse(
  error: CallError,
  status: number,
  options: ProblemOptions,
): Response {
  const callId = newCallId();
  const headers = baseHeaders();
  headers.set("x-request-id", callId);
  if (error.retryAfterS !== undefined)
    headers.set("retry-after", String(Math.ceil(error.retryAfterS)));
  return problemResponse(
    {
      call_id: callId,
      cost: { charged_usd: "0" },
      state: "failed",
      error: serializeError(error, false),
    },
    status,
    error.code,
    headers,
    options,
  );
}

function baseHeaders(): Headers {
  return new Headers({
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
}

type ProblemBody =
  | Omit<Extract<CallProblem, { state: "failed" }>, keyof ProblemFields>
  | Omit<
      Extract<CallProblem, { state: "needs_user_action" }>,
      keyof ProblemFields
    >;

interface ProblemFields {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail?: string;
}

function problemResponse(
  body: ProblemBody,
  status: number,
  code: string,
  headers: Headers,
  options: ProblemOptions,
): Response {
  const base = new URL(options.problemBaseUrl);
  if (
    base.protocol !== "https:" ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  )
    throw new Error("Problem types require an absolute HTTPS prefix");
  const problem: CallProblem = {
    ...body,
    type: `${base.href.replace(/\/$/, "")}/${code}`,
    title: code.charAt(0).toUpperCase() + code.slice(1).replaceAll("_", " "),
    status,
    ...(options.detail === undefined ? {} : { detail: options.detail }),
  };
  headers.set("content-type", "application/problem+json");
  return Response.json(problem, { status, headers });
}

function errorStatus(code: keyof typeof ERRORS): number {
  if (code === "call_expired")
    throw new Error("call_expired is only returned when reading a call");
  return ERRORS[code].http;
}
