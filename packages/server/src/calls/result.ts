import type { ProviderCost } from "@duang-ai/engine/cost";
import type { CallId } from "@duang-ai/engine/ids";
import type { MicroUsd } from "@duang-ai/engine/money";
import type { CallerRequest } from "@duang-ai/engine/request";
import type { CallError, UserAction } from "./error";
import type { ServedBy, Target } from "./target";

export type { CallId };

export interface Cost {
  /** What this deployment charged the team. */
  readonly charged: MicroUsd;
  /**
   * What providers said they charged the team's own accounts, as they said it, one for each
   * attempt that told. What a deployment's own account was charged is never here.
   */
  readonly providerCharges?: readonly ({
    readonly provider: string;
  } & ProviderCost)[];
  /** Held and not yet settled; shown only while a call is pending. */
  readonly reserved?: MicroUsd;
  /** The team's balance after this call. Absent where there is no wallet. */
  readonly balance?: MicroUsd;
}

export interface AttemptSummary {
  readonly provider: string;
  readonly state:
    | "succeeded"
    | "no_result"
    | "failed"
    | "unknown"
    | "expired"
    | "pending";
  readonly charged: MicroUsd;
  /** Why a failed attempt failed, as the call's error is told. */
  readonly error?: CallError["code"];
  /** What the provider said it charged the team's own account. */
  readonly providerCharge?: ProviderCost;
}

/** What the provider returned, kept for 24 hours after the call ends. */
export interface ResultContent {
  /** A capability call's normalized result. */
  readonly output?: unknown;
  /** The provider's own response. */
  readonly data?: unknown;
  /**
   * For a request to an operation that pages: the request for the next page, ready to send, or
   * `null` on the last.
   */
  readonly nextPage?: CallerRequest | null;
  /**
   * For a capability call served by an operation that pages: the cursor of the call for the page
   * after this one, or `null` on the last.
   */
  readonly nextCursor?: string | null;
  /** Binary or separately stored content, without exposing a provider credential. */
  readonly download?: {
    readonly url: string;
    readonly expiresAt: number;
  };
  /** Only for requests: the provider's status and headers. */
  readonly http?: {
    readonly status: number;
    readonly headers: Readonly<Record<string, string>>;
  };
  readonly truncated?: {
    readonly returned: number;
    readonly total: number;
    readonly downloadUrl: string;
  };
}

export function assertResultContent(
  target: Target,
  content: ResultContent,
): void {
  if (target.kind === "request") {
    if (content.output !== undefined || content.http === undefined)
      throw new Error(
        "A request's content requires HTTP metadata and cannot contain normalized output",
      );
    if (content.nextPage !== undefined && target.operation === undefined)
      throw new Error("Only a request to an operation has a next page");
    const { status, headers } = content.http;
    if (
      !Number.isInteger(status) ||
      status < 200 ||
      status > 599 ||
      headers === null ||
      Array.isArray(headers) ||
      typeof headers !== "object"
    )
      throw new Error("Invalid response metadata");
    for (const [name, value] of Object.entries(headers))
      if (
        !/^[!#$%&'*+.^_`|~0-9a-z-]+$/.test(name) ||
        typeof value !== "string" ||
        /[\r\n\0]/.test(value)
      )
        throw new Error("Invalid response header");
  } else if (content.http !== undefined || content.nextPage !== undefined)
    throw new Error("Only requests expose provider HTTP metadata and pages");
}

/** After retention the receipt remains and the content does not. */
export type Retained =
  | { readonly resultExpired: true }
  | ({ readonly resultExpired?: false } & ResultContent);

export type CallResult = {
  readonly callId: CallId;
  readonly target: Target;
  readonly metadata?: Readonly<Record<string, string>>;
  readonly cost: Cost;
  /** Only for calls routed across providers. */
  readonly attempts?: readonly AttemptSummary[];
} & (
  | ({
      readonly state: "succeeded";
      readonly servedBy: ServedBy;
    } & Retained)
  | { readonly state: "no_result"; readonly servedBy: ServedBy }
  | ({
      readonly state: "pending";
      readonly pollAfterS: number;
      readonly expiresAt: number;
    } & ResultContent)
  | { readonly state: "needs_user_action"; readonly userAction: UserAction }
  | { readonly state: "failed"; readonly error: CallError }
);
