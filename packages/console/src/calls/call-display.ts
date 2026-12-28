import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { capabilityCopy, providerCopy } from "../catalog-zh";
import type { Locale } from "../locale-contract";
import {
  type CapabilitySummary,
  getSource,
  type Source,
  type SourceDetail,
  type SourceOperation,
} from "../sources/sources-requests";
import { targetOf } from "./call-facts";
import type { CallResult, CallSummary } from "./calls-queries";

export interface CallDisplayInfo {
  readonly title: string;
  readonly subtitle: string;
  readonly providerName: string | null;
  readonly providerTitle: string;
  readonly providerLogo: string | undefined;
  readonly rawTarget: string;
}

export interface CallDisplayContext {
  readonly sources?: readonly Source[] | undefined;
  readonly capabilities?: readonly CapabilitySummary[] | undefined;
  readonly sourceDetails?: ReadonlyMap<string, SourceDetail> | undefined;
}

const PLACEHOLDER_SUMMARY_RE =
  /^(?:(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\S+|\(experimental\)\.?)$/i;

const REST_ACTION_SUFFIXES: ReadonlyArray<readonly [string, string]> = [
  ["-partial-update", "Update"],
  ["-retrieve", "Get"],
  ["-destroy", "Delete"],
  ["-delete", "Delete"],
  ["-create", "Create"],
  ["-update", "Update"],
  ["-list", "List"],
];

function extractHost(value: string): string | undefined {
  const withoutScheme = value
    .trim()
    .replace(/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//, "");
  const hostPart = withoutScheme.split(/[/?#]/, 1)[0]?.toLowerCase();
  if (hostPart === undefined || !hostPart.includes(".")) return undefined;
  return hostPart.replace(/^www\./, "");
}

function stripTrailingPeriod(text: string): string {
  return text.trim().replace(/\.+$/, "");
}

function humanizeSlug(slug: string): string {
  const cleaned = slug.replace(/[-_.]+/g, " ").trim();
  if (cleaned.length === 0) return slug;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Turn OpenAPI / REST operation names such as `query-create` or `actions-list`
 * into natural verb-noun phrases (`Create query`, `List actions`).
 */
export function humanizeOperationName(name: string): string {
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();
  for (const [suffix, verb] of REST_ACTION_SUFFIXES) {
    if (lower.endsWith(suffix) && trimmed.length > suffix.length) {
      const subject = trimmed
        .slice(0, trimmed.length - suffix.length)
        .replace(/[-_.]+/g, " ")
        .trim();
      if (subject.length > 0) {
        return `${verb} ${subject.toLowerCase()}`;
      }
    }
  }
  return humanizeSlug(trimmed);
}

function isUsableSummary(summary: string | undefined): summary is string {
  if (summary === undefined) return false;
  const trimmed = summary.trim();
  if (trimmed.length === 0) return false;
  return !PLACEHOLDER_SUMMARY_RE.test(trimmed);
}

/**
 * Strip the leading scheme and host from an operation id or URL so secondary
 * lines stay readable without repeating the provider hostname.
 */
function concisePath(value: string): string {
  const withoutScheme = value.replace(/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//, "");
  const slashIndex = withoutScheme.indexOf("/");
  if (slashIndex === -1) return value;
  const path = withoutScheme.slice(slashIndex);
  return path.length > 0 && path !== "/" ? path : value;
}

/**
 * Resolve the provider name associated with a call across all call states,
 * preferring served provider, required account provider, server-recorded
 * `call.provider`, and first attempt provider in order.
 */
export function resolveProviderName(
  call: CallSummary | CallResult,
): string | null {
  if (call.state === "succeeded" || call.state === "no_result") {
    return call.served_by.provider;
  }
  if (
    call.state === "needs_user_action" &&
    call.user_action.kind === "connect_account"
  ) {
    return call.user_action.provider;
  }
  if (
    "provider" in call &&
    typeof call.provider === "string" &&
    call.provider.length > 0
  ) {
    return call.provider;
  }
  const firstAttempt = call.attempts?.[0]?.provider;
  return firstAttempt !== undefined && firstAttempt.length > 0
    ? firstAttempt
    : null;
}

function matchOperation(
  operations: readonly SourceOperation[],
  operationId: string,
  method: string | undefined,
): SourceOperation | undefined {
  const upperMethod = method?.toUpperCase();
  if (upperMethod !== undefined) {
    const byMethodAndId = operations.find(
      (op) => op.method.toUpperCase() === upperMethod && op.id === operationId,
    );
    if (byMethodAndId !== undefined) return byMethodAndId;
  }
  return (
    operations.find((op) => op.id === operationId) ??
    operations.find((op) => op.name === operationId)
  );
}

/**
 * Resolve a call into a human-readable primary action title, concise technical
 * subtitle, and provider metadata for activity lists and call detail headers.
 */
export function describeCall(
  call: CallSummary | CallResult,
  locale: Locale,
  context: CallDisplayContext = {},
): CallDisplayInfo {
  const rawTarget = targetOf(call);
  const providerName = resolveProviderName(call);
  const source =
    providerName !== null
      ? context.sources?.find((one) => one.name === providerName)
      : undefined;

  const hostFallback =
    providerName === null
      ? extractHost(
          ("operation" in call && call.operation !== undefined
            ? call.operation
            : undefined) ??
            ("request" in call && call.request !== undefined
              ? call.request.url
              : ""),
        )
      : undefined;

  const providerTitle =
    source !== undefined
      ? providerCopy(
          source.name,
          { title: source.title, summary: source.summary ?? "" },
          locale,
        ).title
      : (providerName ?? hostFallback ?? "");
  const providerLogo = source?.logo;

  // 1. Capability call: localized human-readable capability title.
  if ("capability" in call && call.capability !== undefined) {
    const cap = context.capabilities?.find(
      (one) => one.name === call.capability,
    );
    const title =
      cap !== undefined
        ? capabilityCopy(
            cap.name,
            { title: cap.title, summary: cap.summary },
            locale,
          ).title
        : humanizeSlug(call.capability);
    return {
      title,
      subtitle: call.capability === title ? "" : call.capability,
      providerName,
      providerTitle,
      providerLogo,
      rawTarget,
    };
  }

  const method =
    "request" in call && call.request !== undefined
      ? call.request.method.toUpperCase()
      : undefined;

  // 2. Operation call: match operation summary or humanized operation name.
  if ("operation" in call && call.operation !== undefined) {
    const detail =
      providerName !== null
        ? context.sourceDetails?.get(providerName)
        : undefined;
    const matched =
      detail !== undefined
        ? matchOperation(detail.operations, call.operation, method)
        : undefined;

    const shortPath = concisePath(call.operation);
    const endpointLabel =
      method !== undefined ? `${method} ${shortPath}` : shortPath;

    if (matched !== undefined) {
      if (isUsableSummary(matched.summary)) {
        const title = stripTrailingPeriod(matched.summary);
        return {
          title,
          subtitle: endpointLabel === title ? "" : endpointLabel,
          providerName,
          providerTitle,
          providerLogo,
          rawTarget,
        };
      }
      if (matched.name.trim().length > 0) {
        const title = humanizeOperationName(matched.name);
        return {
          title,
          subtitle: endpointLabel === title ? "" : endpointLabel,
          providerName,
          providerTitle,
          providerLogo,
          rawTarget,
        };
      }
    }

    return {
      title: endpointLabel,
      subtitle: "",
      providerName,
      providerTitle,
      providerLogo,
      rawTarget,
    };
  }

  // 3. Raw HTTP request without matched operation.
  if ("request" in call && call.request !== undefined) {
    const shortPath = concisePath(call.request.url);
    const title = `${call.request.method.toUpperCase()} ${shortPath}`;
    const host = extractHost(call.request.url) ?? "";
    return {
      title,
      subtitle: host === providerTitle.toLowerCase() ? "" : host,
      providerName,
      providerTitle,
      providerLogo,
      rawTarget,
    };
  }

  return {
    title: rawTarget || providerTitle,
    subtitle: "",
    providerName,
    providerTitle,
    providerLogo,
    rawTarget,
  };
}

/**
 * Lazily fetch and cache provider operation details only for distinct known
 * providers appearing with operation calls in the rendered list.
 */
export function useCallSourceDetails(
  teamId: string,
  calls: readonly (CallSummary | CallResult)[],
  sources: readonly Source[] | undefined,
): ReadonlyMap<string, SourceDetail> {
  const providerNames = useMemo(() => {
    if (sources === undefined) return [] as string[];
    const known = new Set(sources.map((one) => one.name));
    const seen = new Set<string>();
    for (const call of calls) {
      if (!("operation" in call) || call.operation === undefined) continue;
      const provider = resolveProviderName(call);
      if (provider !== null && known.has(provider)) {
        seen.add(provider);
      }
    }
    return [...seen].sort();
  }, [calls, sources]);

  const queries = useQueries({
    queries: providerNames.map((name) => ({
      queryKey: ["connections", teamId, "providers", name] as const,
      queryFn: () => getSource(teamId, name),
      staleTime: Number.POSITIVE_INFINITY,
      retry: false,
    })),
  });

  return useMemo(() => {
    const map = new Map<string, SourceDetail>();
    for (let i = 0; i < providerNames.length; i++) {
      const name = providerNames[i];
      const data = queries[i]?.data;
      if (name !== undefined && data !== undefined) {
        map.set(name, data);
      }
    }
    return map;
  }, [providerNames, queries]);
}
