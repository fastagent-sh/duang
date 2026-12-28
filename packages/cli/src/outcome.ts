/** What a command ends with: the exit status, and what it says. */
export interface Outcome {
  readonly exit: number;
  /** One JSON object, which is all of what is written to stdout with `--json`. */
  readonly value: unknown;
  /** What is written instead, unless JSON is asked for. */
  readonly text?: string;
  /** When true, `--jq` was already applied by the command (e.g. written to `--output`). */
  readonly skipJq?: boolean;
}

/**
 * How a command ends, as a script tells it apart (§11.2): what the script should do about it is
 * in the JSON, which says more than a number can.
 */
export const EXIT = {
  /** Success, no result, and a request that was only made. */
  ok: 0,
  failed: 1,
  usage: 2,
  fixInput: 3,
  /** A person has to do something, or the call is the person's to decide. */
  humanAction: 4,
  /** Trying again, or elsewhere, may do. */
  retry: 5,
  /** Waiting ran out while the work is still going. */
  waiting: 6,
  /** Interrupted by SIGINT / SIGTERM while waiting. */
  interrupted: 130,
} as const;

export function failure(
  exit: number,
  code: string,
  message: string,
  more: Record<string, unknown> = {},
): Outcome {
  return { exit, value: { error: { code, message, ...more } }, text: message };
}
