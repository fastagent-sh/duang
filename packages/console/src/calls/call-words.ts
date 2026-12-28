import type {
  Attempt,
  CallError,
  CallErrorCode,
} from "@duang-ai/api/management";
import { m } from "../i18n";

export function whyFailedMessage(code: CallErrorCode): string {
  switch (code) {
    case "invalid_input":
      return m.calls_err_invalid_input();
    case "unknown_operation":
      return m.calls_err_unknown_operation();
    case "unknown_provider":
      return m.calls_err_unknown_provider();
    case "provider_rejected":
      return m.calls_err_provider_rejected();
    case "cost_limit_exceeded":
      return m.calls_err_cost_limit_exceeded();
    case "not_priced":
      return m.calls_err_not_priced();
    case "provider_unavailable":
      return m.calls_err_provider_unavailable();
    case "all_providers_failed":
      return m.calls_err_all_providers_failed();
    case "rate_limited":
      return m.calls_err_rate_limited();
    case "idempotency_conflict":
      return m.calls_err_idempotency_conflict();
    case "internal_error":
      return m.calls_err_internal_error();
    case "not_permitted":
      return m.calls_err_not_permitted();
    case "outcome_unknown":
      return m.calls_err_outcome_unknown();
    case "call_expired":
      return m.calls_err_call_expired();
  }
}

/**
 * What went wrong, as specifically as is known: the first thing wrong with the input when the
 * server named it, and else what the code means.
 */
export function causeOf(error: CallError): string {
  const [first, ...rest] = error.fields ?? [];
  if (first === undefined) return whyFailedMessage(error.code);
  const where = first.at === "" ? "" : `${first.at}: `;
  const more =
    rest.length === 0
      ? ""
      : ` ${m.calls_err_more_fields({ count: String(rest.length) })}`;
  return `${where}${first.problem.replace(/\.$/, "")}${more}.`;
}

export function attemptStateMessage(state: Attempt["state"]): string {
  switch (state) {
    case "succeeded":
      return m.calls_attempt_succeeded();
    case "no_result":
      return m.calls_attempt_no_result();
    case "failed":
      return m.calls_attempt_failed();
    case "unknown":
      return m.calls_attempt_unknown();
    case "expired":
      return m.calls_attempt_expired();
    case "pending":
      return m.calls_attempt_pending();
  }
}

export function whatIsWantedMessage(kind: "top_up"): string {
  switch (kind) {
    case "top_up":
      return m.calls_action_top_up();
  }
}
