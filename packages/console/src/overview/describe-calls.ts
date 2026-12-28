import type { CallSummary } from "../calls/calls-queries";
import { m } from "../i18n";
import { getCurrentLocale } from "../theme/locale-store";

const LABELS: readonly {
  state: CallSummary["state"];
  said(count: number): string;
}[] = [
  {
    state: "succeeded",
    said: (n) => m.overview_describe_succeeded({ count: String(n) }),
  },
  {
    state: "failed",
    said: (n) => m.overview_describe_failed({ count: String(n) }),
  },
  {
    state: "no_result",
    said: (n) => m.overview_describe_no_result({ count: String(n) }),
  },
  {
    state: "needs_user_action",
    said: (n) => m.overview_describe_needs_action({ count: String(n) }),
  },
  {
    state: "pending",
    said: (n) => m.overview_describe_pending({ count: String(n) }),
  },
];

/** What became of the calls, in a sentence: how many, and how many of each kind that there are. */
export function describeCalls(calls: readonly CallSummary[]): string {
  const parts = LABELS.map((label) => ({
    label,
    count: calls.filter((call) => call.state === label.state).length,
  }))
    .filter((part) => part.count > 0)
    .map((part) => part.label.said(part.count));
  const zh = getCurrentLocale() === "zh-cn";
  let said: string;
  if (zh) {
    said = parts.join("，");
  } else {
    const last = parts.pop();
    said =
      last === undefined
        ? ""
        : parts.length === 0
          ? last
          : `${parts.join(", ")} and ${last}`;
  }
  const n = calls.length;
  return n === 1
    ? m.overview_describe_summary_single({ parts: said })
    : m.overview_describe_summary_multi({ count: String(n), parts: said });
}
