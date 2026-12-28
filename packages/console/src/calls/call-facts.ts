import { m } from "../i18n";
import { formatDuration } from "../lib/dates";
import type { CallResult, CallSummary } from "./calls-queries";

/** What a call is about: the capability or operation asked for, or the request made, without its query. */
export function targetOf(call: CallSummary | CallResult): string {
  if ("capability" in call && call.capability !== undefined)
    return call.capability;
  if ("operation" in call && call.operation !== undefined)
    return call.operation;
  if (!("request" in call) || call.request === undefined) return "";
  const url = new URL(call.request.url);
  return `${call.request.method} ${url.host}${url.pathname}`;
}

/** Who served it, when anyone has: the provider, and the account it was served as. */
export function servedBy(call: CallSummary | CallResult): string | null {
  if (call.state !== "succeeded" && call.state !== "no_result") return null;
  const { served_by: served } = call;
  return [served.provider, "account" in served ? served.account : undefined]
    .filter(Boolean)
    .join(" · ");
}

export function cost(call: CallSummary | CallResult): string {
  if (call.state === "pending")
    return m.calls_cost_up_to({ usd: call.cost.reserved_usd });
  return `$${call.cost.charged_usd}`;
}

/** How long a call took: nothing to say while it has not ended. */
export function took(times: {
  created_at: string;
  finished_at?: string | undefined;
}): string | null {
  if (times.finished_at === undefined) return null;
  return formatDuration(
    new Date(times.finished_at).getTime() -
      new Date(times.created_at).getTime(),
  );
}
