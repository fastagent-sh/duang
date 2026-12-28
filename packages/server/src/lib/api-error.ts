import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";

export type ApiCode =
  | "invalid_request"
  | "unauthenticated"
  | "forbidden"
  | "not_recipient"
  | "email_not_verified"
  | "invalid_origin"
  | "not_found"
  | "last_owner"
  | "already_member"
  | "already_invited"
  | "limit_reached"
  | "conflict"
  | "gone"
  | "name_taken"
  | "address_taken"
  | "in_use"
  | "unreachable"
  | "too_large"
  | "too_many_requests";

export type ApiStatus = 400 | 401 | 403 | 404 | 409 | 410 | 413 | 422 | 429;

/** `problem` says in words what is wrong, where the code and the field are not enough. */
export function apiError(
  status: ApiStatus,
  code: ApiCode,
  field?: string,
  problem?: string,
): HTTPException {
  return new HTTPException(status, {
    res: Response.json(
      {
        error: code,
        ...(field ? { field } : {}),
        ...(problem ? { problem } : {}),
      },
      { status },
    ),
  });
}

/** What a module says about one of its own errors, or nothing when the error is not its own. */
export type ErrorTranslation = (error: Error) => HTTPException | undefined;

/**
 * Answers the errors the given translations know and passes every other error on, so that a
 * module's routes answer for their own errors and the server for everything else.
 */
export function answerErrors(
  ...translations: readonly ErrorTranslation[]
): ErrorHandler {
  return (error) => {
    for (const translate of translations) {
      const translated = translate(error);
      if (translated !== undefined) return translated.getResponse();
    }
    throw error;
  };
}
