import type { MailFailure } from "@duang-ai/api/management";
import { configuredApiOrigin } from "./server-origin";

/**
 * Why a request did not give an answer. The pages show these in their own words and never the
 * server's, which can name things the person has no business with.
 */
export type RequestFailure =
  /**
   * The server answered no: its status, the code it gave, if it gave one, and the field of the
   * body it named as wrong, if it named one.
   */
  | {
      readonly kind: "refused";
      readonly status: number;
      readonly code?: string;
      readonly field?: string;
      /**
       * What the server said is wrong, in words. Shown only where it can be about nothing but
       * what the person sent, such as a document they imported.
       */
      readonly problem?: string;
    }
  /** Nothing answered. */
  | { readonly kind: "unreachable" }
  /** The server failed, or answered with something this page does not understand. */
  | { readonly kind: "unexpected"; readonly status?: number };

export class RequestError extends Error {
  readonly failure: RequestFailure;
  constructor(failure: RequestFailure) {
    super(`Request failed: ${failure.kind}`);
    this.name = "RequestError";
    this.failure = failure;
  }
}

/** The server does not know who is asking: no session, or one that has ended. */
export function isUnauthenticated(error: unknown): boolean {
  return (
    error instanceof RequestError &&
    error.failure.kind === "refused" &&
    error.failure.status === 401 &&
    error.failure.code === "unauthenticated"
  );
}

export interface Request {
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly path: string;
  readonly body?: unknown;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Rejects an empty string as a client-side field refusal before sending a request. */
export function assertNonEmpty(value: string, field: string): void {
  if (value.length === 0) {
    throw new RequestError({
      kind: "refused",
      status: 400,
      code: "invalid_request",
      field,
    });
  }
}

/** Rejects a string outside `[min, max]` length as a client-side field refusal. */
export function assertLength(
  value: string,
  min: number,
  max: number,
  field: string,
): void {
  if (value.length < min || value.length > max) {
    throw new RequestError({
      kind: "refused",
      status: 400,
      code: "invalid_request",
      field,
    });
  }
}

/** Encodes a non-empty path segment. */
export function encodeSegment(value: string, field = "id"): string {
  assertNonEmpty(value, field);
  return encodeURIComponent(value);
}

// Console action links (connect, top up) use `appOrigin`, which may be `http://` only on loopback
// (matching `packages/api/src/schemas/calls.ts`).
const ACTION_URL_PATTERN =
  /^(?:https:\/\/|http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$))/;

export function assertSafeActionUrl(url: unknown, status = 200): void {
  if (typeof url !== "string" || !ACTION_URL_PATTERN.test(url)) {
    throw new RequestError({ kind: "unexpected", status });
  }
}

/**
 * Sends a request to the server this page came from, and returns its good answer as `Answer`.
 */
export async function request<Answer>(options: Request): Promise<Answer> {
  const answer = await send(options);
  try {
    return (await answer.json()) as Answer;
  } catch {
    throw new RequestError({ kind: "unexpected", status: answer.status });
  }
}

/** Sends a request whose good answer has nothing to read. */
export async function requestDone(options: Request): Promise<void> {
  await send(options);
}

/**
 * Sends a request that may answer 503 with `MailFailure` (used for team invitations whose email
 * could not be delivered after the invitation itself was created).
 */
export async function requestMailOutcome<Answer>(options: Request): Promise<
  | { readonly kind: "ok"; readonly value: Answer }
  | {
      readonly kind: "mail_failure";
      readonly status: number;
      readonly failure: MailFailure;
    }
> {
  const answer = await rawFetch(options);
  if (answer.ok) {
    try {
      return { kind: "ok", value: (await answer.json()) as Answer };
    } catch {
      throw new RequestError({ kind: "unexpected", status: answer.status });
    }
  }
  if (answer.status === 503) {
    const body = await readJson(answer);
    if (isMailFailureBody(body)) {
      return { kind: "mail_failure", status: answer.status, failure: body };
    }
  }
  throw await responseFailure(answer);
}

async function rawFetch(options: Request): Promise<Response> {
  const origin = configuredApiOrigin();
  try {
    return await fetch(
      origin === undefined ? options.path : new URL(options.path, origin),
      {
        method: options.method,
        credentials: origin === undefined ? "same-origin" : "include",
        headers: {
          accept: "application/json",
          ...(options.body === undefined
            ? {}
            : { "content-type": "application/json" }),
        },
        ...(options.body === undefined
          ? {}
          : { body: JSON.stringify(options.body) }),
      },
    );
  } catch {
    throw new RequestError({ kind: "unreachable" });
  }
}

async function send(options: Request): Promise<Response> {
  const answer = await rawFetch(options);
  if (answer.ok) return answer;
  throw await responseFailure(answer);
}

async function responseFailure(answer: Response): Promise<RequestError> {
  if (answer.status >= 400 && answer.status < 500) {
    const body = await readJson(answer);
    const code = codeOf(body);
    const field = fieldOf(body);
    const problem = problemOf(body);
    return new RequestError({
      kind: "refused",
      status: answer.status,
      ...(code === undefined ? {} : { code }),
      ...(field === undefined ? {} : { field }),
      ...(problem === undefined ? {} : { problem }),
    });
  }
  return new RequestError({ kind: "unexpected", status: answer.status });
}

async function readJson(answer: Response): Promise<unknown> {
  try {
    return await answer.json();
  } catch {
    return undefined;
  }
}

// The server's own routes answer `{ error }` and the sign-in routes `{ code }`.
function codeOf(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  if (typeof body.error === "string") return body.error;
  if (typeof body.code === "string") return body.code;
  return undefined;
}

function fieldOf(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  return typeof body.field === "string" ? body.field : undefined;
}

function problemOf(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  return typeof body.problem === "string" ? body.problem : undefined;
}

function isMailFailureBody(body: unknown): body is MailFailure {
  if (!isRecord(body)) return false;
  if (body.error !== "mail_delivery_failed") return false;
  if (!isRecord(body.invitation)) return false;
  const inv = body.invitation;
  return (
    typeof inv.id === "string" &&
    typeof inv.email === "string" &&
    (inv.role === "owner" || inv.role === "member") &&
    typeof inv.status === "string" &&
    typeof inv.expires_at === "string" &&
    typeof inv.created_at === "string" &&
    isRecord(inv.inviter) &&
    typeof inv.inviter.id === "string" &&
    typeof inv.inviter.name === "string" &&
    typeof inv.inviter.email === "string"
  );
}
