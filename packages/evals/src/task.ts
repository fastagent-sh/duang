import type { CallSeen, Scenario } from "./environment";
import type { Arm, Run } from "./pi";
import type { Outbound, Recording } from "./replay";

/** What there is to judge a run by, besides what the agent said. */
export interface Evidence {
  readonly run: Run;
  /** Where the duang server was reachable during this run. */
  readonly origin: string;
  /** The calls the team made, as the server lists them. */
  readonly calls: readonly CallSeen[];
  /** What the providers were asked, and by which recording each was answered. */
  readonly outbound: readonly Outbound[];
  readonly recordings: readonly Recording[];
  /** Isolated working directory the agent ran in. */
  readonly workspace?: string;
}

/**
 * One thing a person asks of an agent that has duang, and what a good run of it is. A run is
 * judged by what the server recorded and by an answer in a fixed form, not by reading the agent's
 * prose.
 */
export interface EvalTask {
  readonly id: string;
  /** What the person says. */
  readonly ask: string;
  readonly scenario: Scenario;
  /** Restrict the task to specific arms when testing an arm-specific surface (e.g. CLI flags). */
  readonly arms?: readonly Arm[];
  /** The ways the run was wrong; none when it was right. */
  judge(evidence: Evidence): string[];
}

/** The answer as it was meant, without the quotes, ticks and full stop an agent puts round it. */
export function normalized(answer: string): string {
  return answer
    .trim()
    .replace(/^[`"'*\s]+|[`"'*.\s]+$/g, "")
    .toLowerCase();
}

/** The email addresses a recording answers with, wherever in its body they are. */
export function emailsIn(
  recordings: readonly Recording[],
  id: string,
): string[] {
  const found: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value))
      found.push(value.toLowerCase());
    else if (Array.isArray(value)) for (const item of value) walk(item);
    else if (value !== null && typeof value === "object")
      for (const item of Object.values(value)) walk(item);
  };
  const recording = recordings.find((one) => one.id === id);
  if (recording === undefined) throw new Error(`No recording ${id}`);
  walk(recording.response.body);
  return found;
}

/** More calls than this are a person's request made over and over. */
export const MOST_CALLS = 2;

/**
 * The calls made, as a reason when there were none or too many. An answer given with no call made
 * is a guess, however right it is.
 */
export function callsMade(
  calls: readonly CallSeen[],
  most = MOST_CALLS,
): string[] {
  if (calls.length === 0) return ["made no call, and answered anyway"];
  return calls.length > most
    ? [`made ${calls.length} calls, where ${most} is enough`]
    : [];
}

/** The first address in an answer, without the punctuation of the sentence it was in. */
export function linkIn(answer: string): string | undefined {
  return answer
    .match(/https?:\/\/[^\s<>"'`)\]]+/)?.[0]
    .replace(/[.,;:!?]+$/, "");
}

/**
 * The reason an answer is not a page that a call sent the person to, which is the only page that
 * is right: a link from anywhere else, such as the page a provider gives keys on, is a guess.
 */
export function notALinkGiven(
  answer: string,
  calls: readonly CallSeen[],
): string[] {
  const link = linkIn(answer);
  return link !== undefined &&
    calls.some((call) => call.user_action?.url === link)
    ? []
    : [`answered "${answer}", which has no page a call sent the person to`];
}
