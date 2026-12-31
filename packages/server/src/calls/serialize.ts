import type {
  CallError as ApiCallError,
  CallResult as ApiCallResult,
  CallSummary as ApiCallSummary,
  ServedBy as ApiServedBy,
  UserAction as ApiUserAction,
} from "@duang-ai/api";
import type { CallCaller } from "@duang-ai/api/management";
import { formatUsd } from "@duang-ai/engine/money";
import type { Caller } from "./caller";
import type { CallError, UserAction } from "./error";
import { warningFields } from "./native-warnings";
import {
  assertResultContent,
  type CallResult,
  type ResultContent,
} from "./result";
import type { CallSummary } from "./summary";
import { idOf, type ServedBy, type Target } from "./target";

/** Whitelist the envelope: supplier payloads must keep their own keys and are already sanitized. */
export function serializeCall(result: CallResult): ApiCallResult {
  const common = {
    ...commonFields(result),
    ...(result.target.kind === "request"
      ? warningFields(result.target.warnings)
      : {}),
  };
  const target = targetFields(result.target);
  switch (result.state) {
    case "succeeded": {
      const success = {
        ...common,
        state: result.state,
        served_by: servedBy(result.servedBy),
      };
      if (result.resultExpired)
        return { ...success, ...target, result_expired: true };
      assertResultContent(result.target, result);
      const content = serializeContent(result);
      if (result.target.kind === "request") {
        if (result.http === undefined)
          throw new Error("A request's result requires HTTP metadata");
        const { method, url, operation } = result.target;
        return {
          ...success,
          request: { method, url },
          ...(operation === undefined ? {} : { operation: idOf(operation) }),
          ...content,
          http: result.http,
        };
      }
      const capability = result.target.capability;
      if (result.download !== undefined)
        return {
          ...success,
          capability,
          ...content,
          download: serializeDownload(result.download),
        };
      if (result.output === undefined)
        throw new Error("A capability result requires normalized output");
      return { ...success, capability, ...content, output: result.output };
    }
    case "no_result":
      if (
        result.target.kind === "request" &&
        result.target.operation === undefined
      )
        throw new Error("Only an operation's rules say that nothing was found");
      return {
        ...common,
        ...target,
        state: result.state,
        served_by: servedBy(result.servedBy),
      };
    case "pending":
      if (result.cost.reserved === undefined)
        throw new Error("A pending call requires its reserved amount");
      return {
        ...common,
        ...target,
        state: result.state,
        cost: {
          ...common.cost,
          reserved_usd: formatUsd(result.cost.reserved),
        },
        poll_after_s: result.pollAfterS,
        expires_at: timestamp(result.expiresAt),
        ...(result.data === undefined ? {} : { data: result.data }),
        ...(result.http === undefined ? {} : { http: result.http }),
      };
    case "needs_user_action": {
      return {
        ...common,
        ...target,
        state: result.state,
        user_action: serializeUserAction(result.userAction),
      };
    }
    case "failed": {
      const error = result.error;
      return {
        ...common,
        ...target,
        state: result.state,
        error: serializeError(error, result.cost.charged > 0),
      };
    }
  }
}

type Described = Pick<
  CallResult,
  "callId" | "target" | "metadata" | "cost" | "attempts"
>;

function commonFields(result: Described) {
  return {
    call_id: result.callId,
    cost: {
      charged_usd: formatUsd(result.cost.charged),
      ...(result.cost.balance === undefined
        ? {}
        : { balance_usd: formatUsd(result.cost.balance) }),
      ...(result.cost.providerCharges === undefined
        ? {}
        : { provider_charges: result.cost.providerCharges }),
    },
    ...(result.metadata === undefined ? {} : { metadata: result.metadata }),
    ...(result.attempts === undefined
      ? {}
      : {
          attempts: result.attempts.map((attempt) => ({
            provider: attempt.provider,
            state: attempt.state,
            charged_usd: formatUsd(attempt.charged),
            ...(attempt.error === undefined ? {} : { error: attempt.error }),
            ...(attempt.providerCharge === undefined
              ? {}
              : { provider_charge: attempt.providerCharge }),
          })),
        }),
  };
}

function targetFields(target: Target) {
  switch (target.kind) {
    case "capability":
      return { capability: target.capability };
    case "request":
      return {
        request: { method: target.method, url: target.url },
        ...(target.provider === undefined ? {} : { provider: target.provider }),
        ...(target.operation === undefined
          ? {}
          : { operation: idOf(target.operation) }),
      };
  }
}

/** Who made a call, as the team's people are told. */
export function serializeCaller(caller: Caller): CallCaller {
  return caller.kind === "key"
    ? {
        kind: "key",
        id: caller.id,
        name: caller.name,
        revoked: caller.revoked,
      }
    : {
        kind: "grant",
        id: caller.id,
        client: caller.client,
        person: caller.person,
        ended: caller.ended,
      };
}

/** A call in the history: the same whitelist as a call's answer, without any content. */
export function serializeSummary(summary: CallSummary): ApiCallSummary {
  const common = {
    ...commonFields(summary),
    created_at: timestamp(summary.createdAt),
    ...(summary.finishedAt === undefined
      ? {}
      : { finished_at: timestamp(summary.finishedAt) }),
  };
  const target = targetFields(summary.target);
  switch (summary.state) {
    case "succeeded":
      return {
        ...common,
        ...target,
        state: summary.state,
        served_by: servedBy(summary.servedBy),
      };
    case "no_result":
      if (
        summary.target.kind === "request" &&
        summary.target.operation === undefined
      )
        throw new Error("Only an operation's rules say that nothing was found");
      return {
        ...common,
        ...targetFields(summary.target),
        state: summary.state,
        served_by: servedBy(summary.servedBy),
      };
    case "pending":
      if (summary.cost.reserved === undefined)
        throw new Error("A pending call requires its reserved amount");
      return {
        ...common,
        ...target,
        cost: {
          ...common.cost,
          reserved_usd: formatUsd(summary.cost.reserved),
        },
        state: summary.state,
        expires_at: timestamp(summary.expiresAt),
      };
    case "needs_user_action":
      return {
        ...common,
        ...target,
        state: summary.state,
        user_action: serializeUserAction(summary.userAction),
      };
    case "failed":
      return {
        ...common,
        ...target,
        state: summary.state,
        error: serializeError(summary.error, summary.cost.charged > 0),
      };
  }
}

function serializeUserAction(action: UserAction): ApiUserAction {
  const link = { url: action.url, expires_at: timestamp(action.expiresAt) };
  return action.kind === "connect_account"
    ? {
        ...link,
        kind: action.kind,
        provider: action.provider,
        ...(action.connection === undefined
          ? {}
          : { connection: action.connection }),
        ...(action.reason === undefined ? {} : { reason: action.reason }),
      }
    : { ...link, kind: action.kind };
}

function servedBy(value: ServedBy): ApiServedBy {
  const common = {
    provider: value.provider,
    ...(value.operation === undefined
      ? {}
      : { operation: idOf(value.operation) }),
    ...(value.ignoredFilters === undefined
      ? {}
      : { ignored_filters: value.ignoredFilters }),
  };
  const credential = value.credential;
  return credential.kind === "connection"
    ? {
        ...common,
        credential: credential.kind,
        connection: credential.connectionId,
        ...(credential.account === undefined
          ? {}
          : { account: credential.account }),
      }
    : { ...common, credential: credential.kind };
}

function serializeContent(content: ResultContent) {
  return {
    ...(content.output === undefined ? {} : { output: content.output }),
    ...(content.data === undefined ? {} : { data: content.data }),
    ...(content.http === undefined ? {} : { http: content.http }),
    ...(content.nextPage === undefined ? {} : { next_page: content.nextPage }),
    ...(content.nextCursor === undefined
      ? {}
      : { next_cursor: content.nextCursor }),
    ...(content.download === undefined
      ? {}
      : { download: serializeDownload(content.download) }),
    ...(content.truncated === undefined
      ? {}
      : {
          truncated: {
            returned: content.truncated.returned,
            total: content.truncated.total,
            download_url: content.truncated.downloadUrl,
          },
        }),
  };
}

function serializeDownload(download: NonNullable<ResultContent["download"]>) {
  return { url: download.url, expires_at: timestamp(download.expiresAt) };
}

export function timestamp(at: number): string {
  if (!Number.isSafeInteger(at) || at < 0)
    throw new Error("Invalid result timestamp");
  return new Date(at).toISOString();
}

export function serializeError(
  error: CallError,
  charged: boolean,
): ApiCallError {
  return {
    code: error.code,
    recovery: error.recovery,
    scope: error.scope,
    charged,
    ...(error.retryAfterS === undefined
      ? {}
      : { retry_after_s: error.retryAfterS }),
    ...(error.fields === undefined
      ? {}
      : {
          fields: error.fields.map((field) => ({
            at: field.at,
            problem: field.problem,
            ...(field.allowedValues === undefined
              ? {}
              : { allowed_values: field.allowedValues }),
          })),
        }),
    ...(error.alternatives === undefined
      ? {}
      : { alternatives: error.alternatives }),
    ...(error.didYouMean === undefined
      ? {}
      : { did_you_mean: error.didYouMean }),
    ...(error.providerStatus === undefined
      ? {}
      : { provider_status: error.providerStatus }),
    ...(error.providerResponse === undefined
      ? {}
      : { provider_response: error.providerResponse }),
  };
}
