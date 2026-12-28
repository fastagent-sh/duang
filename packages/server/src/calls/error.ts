import type { CallError as ApiCallError } from "@duang-ai/api";
import type { InputFieldError } from "@duang-ai/engine/input";

export type Recovery = ApiCallError["recovery"];

/** Where the problem is. */
export type ErrorScope = ApiCallError["scope"];

interface ErrorRule {
  /** More than one means the code alone does not say what to do, so the caller must choose. */
  readonly recovery: readonly [Recovery, ...Recovery[]];
  readonly scope: readonly [ErrorScope, ...ErrorScope[]];
  /** For `POST /v1/calls`; absent when the code only appears in `get_call`. */
  readonly http?: number;
}

export const ERRORS = {
  invalid_input: { recovery: ["fix_input"], scope: ["request"], http: 422 },
  unknown_operation: { recovery: ["fix_input"], scope: ["request"], http: 404 },
  unknown_provider: { recovery: ["fix_input"], scope: ["request"], http: 404 },
  provider_rejected: {
    recovery: ["fix_input"],
    scope: ["provider"],
    http: 422,
  },
  cost_limit_exceeded: {
    recovery: ["fix_input"],
    scope: ["request"],
    http: 422,
  },
  not_priced: { recovery: ["fix_input"], scope: ["request"], http: 422 },
  provider_unavailable: {
    recovery: ["switch_provider", "retry"],
    scope: ["provider"],
    http: 503,
  },
  all_providers_failed: {
    recovery: ["retry"],
    scope: ["provider"],
    http: 503,
  },
  rate_limited: {
    recovery: ["retry"],
    scope: ["duang", "provider"],
    http: 429,
  },
  idempotency_conflict: {
    recovery: ["retry"],
    scope: ["request"],
    http: 409,
  },
  internal_error: { recovery: ["retry"], scope: ["duang"], http: 500 },
  not_permitted: { recovery: ["ask_human"], scope: ["request"], http: 403 },
  outcome_unknown: {
    recovery: ["check_outcome"],
    scope: ["provider"],
    http: 504,
  },
  call_expired: { recovery: ["retry"], scope: ["provider"] },
} as const satisfies Record<ApiCallError["code"], ErrorRule>;

export type ErrorCode = keyof typeof ERRORS;

export interface CallError {
  readonly code: ErrorCode;
  readonly recovery: Recovery;
  readonly scope: ErrorScope;
  readonly retryAfterS?: number;
  readonly fields?: readonly InputFieldError[];
  readonly alternatives?: readonly string[];
  readonly didYouMean?: readonly string[];
  readonly providerStatus?: number;
  /** Already redacted: credentials the provider echoed are masked. */
  readonly providerResponse?: unknown;
}

export interface ErrorDetails {
  /** Required when the code allows more than one. */
  readonly recovery?: Recovery;
  readonly scope?: ErrorScope;
  readonly retryAfterS?: number;
  readonly fields?: readonly InputFieldError[];
  readonly alternatives?: readonly string[];
  readonly didYouMean?: readonly string[];
  readonly providerStatus?: number;
  readonly providerResponse?: unknown;
}

/** Fills in what the code determines and refuses a recovery or scope the code does not allow. */
export function callError(
  code: ErrorCode,
  details: ErrorDetails = {},
): CallError {
  const rule: ErrorRule = ERRORS[code];
  const { recovery, scope, ...rest } = details;
  const chosenRecovery = choose(rule.recovery, recovery, "recovery");
  const chosenScope = choose(rule.scope, scope, "scope");
  if (
    rest.retryAfterS !== undefined &&
    !(Number.isFinite(rest.retryAfterS) && rest.retryAfterS >= 0)
  )
    throw new Error("Invalid retry delay");
  return { code, recovery: chosenRecovery, scope: chosenScope, ...rest };
}

/** For data read back from storage, which callError would have refused to build. */
export function assertError(error: CallError): void {
  if (!Object.hasOwn(ERRORS, error.code)) throw new Error("Invalid error code");
  const rule: ErrorRule = ERRORS[error.code];
  if (
    !rule.recovery.includes(error.recovery) ||
    !rule.scope.includes(error.scope)
  )
    throw new Error("Invalid error recovery or scope");
}

export function assertUserAction(action: UserAction): void {
  if (!Object.hasOwn(USER_ACTION_HTTP, action.kind))
    throw new Error("Invalid user action");
  if (action.url.trim() === "" || !Number.isSafeInteger(action.expiresAt))
    throw new Error("Invalid user action link");
  if (action.kind === "connect_account" && action.provider.trim() === "")
    throw new Error("Invalid user action provider");
}

function choose<T extends string>(
  allowed: readonly T[],
  given: T | undefined,
  what: string,
): T {
  if (given === undefined) {
    const [only] = allowed;
    if (allowed.length !== 1 || only === undefined)
      throw new Error(`This error code needs a ${what}`);
    return only;
  }
  if (!allowed.includes(given))
    throw new Error(`This error code does not allow that ${what}`);
  return given;
}

/** Why a connected account cannot be used, when the team has connected one. */
export type ConnectReason =
  | "credential_refused"
  | "authorization_revoked"
  | "missing_scopes"
  | "expired"
  | "deleted";

/** A call that ended because a person has to do something; it never resumes. */
export type UserAction = {
  readonly url: string;
  readonly expiresAt: number;
} & (
  | { readonly kind: "top_up" }
  | {
      readonly kind: "connect_account";
      readonly provider: string;
      /** The connection to reauthorize, absent when none exists yet. */
      readonly connection?: string;
      /** Why the team's connected account cannot be used; absent when it has connected none. */
      readonly reason?: ConnectReason;
    }
);

export const USER_ACTION_HTTP = {
  top_up: 402,
  connect_account: 403,
} as const satisfies Record<UserAction["kind"], number>;
