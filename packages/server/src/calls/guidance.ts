import { connectReason } from "../lib/connect-reason";

/**
 * What a caller does about a call that did not end in a result, said once for every entry point:
 * what the API gives as `next_step` is what the command line shows and what a model is told. It is
 * a pure rendering of the call as it is answered (design §10), so a call repeated under its
 * idempotency key, which is answered as it ended, is told by the time it is read and not by the
 * time it ended: a link that has run out since is said to have.
 */
export function nextStepOf(
  answer: {
    readonly state: string;
    readonly call_id?: unknown;
    readonly poll_after_s?: unknown;
    readonly error?: { readonly code?: unknown };
    readonly user_action?: {
      readonly kind?: unknown;
      readonly url?: unknown;
      readonly provider?: unknown;
      readonly reason?: unknown;
      readonly expires_at?: unknown;
    };
  },
  now: Date,
): { readonly message: string } | undefined {
  if (answer.state === "pending") {
    const waitS =
      typeof answer.poll_after_s === "number" &&
      Number.isFinite(answer.poll_after_s)
        ? Math.max(1, Math.ceil(answer.poll_after_s))
        : 5;
    const id =
      typeof answer.call_id === "string" && answer.call_id !== ""
        ? answer.call_id
        : "this call";
    return {
      message: `This call is still running asynchronously (${id}). Wait ${waitS}s, then call get_call with this call_id to check progress and retrieve the result. Do not start a new call.`,
    };
  }
  if (answer.state === "needs_user_action" && answer.user_action !== undefined)
    return { message: needsAPerson(answer.user_action, now) };
  if (answer.state === "failed" && answer.error?.code === "outcome_unknown")
    return { message: UNKNOWN_OUTCOME };
  return undefined;
}

/**
 * The provider did not answer. Nothing duang can read later says whether the work was done: the
 * call is as it ended, and its idempotency key gives it back and does not send it again. What is
 * left is what can be seen of the provider itself.
 */
const UNKNOWN_OUTCOME =
  "The provider did not answer, so it is not known whether it did what was asked. This call_id and its idempotency_key will always give this answer and do not send the call again, and get_call shows nothing more. If the call only reads, make it again as a new call. If it writes, first look at what the provider has now, with a read of it, and only if the work was not done make the call again, with a new idempotency_key.";

/**
 * A call that ended for want of a person never resumes: once they have done what the link asks,
 * the call is made again as a new call, under a new key if it had one.
 */
function needsAPerson(
  action: NonNullable<Parameters<typeof nextStepOf>[0]["user_action"]>,
  now: Date,
): string {
  const why =
    action.kind === "connect_account" &&
    typeof action.provider === "string" &&
    action.reason !== undefined
      ? ` ${connectReason(action.provider, action.reason)}`.trimEnd()
      : "";
  const again =
    "make the call again as a new call, with a new idempotency_key if it had one";
  const expires = Date.parse(String(action.expires_at));
  if (!Number.isNaN(expires) && expires <= now.getTime())
    return `This call needs a person.${why} Its link has expired, so do not give it to them: ${again}, and give them the link in the new answer.`;
  return `This call needs a person.${why} Give them this link, wait until they say they have done it, then ${again}: ${String(action.url)}`;
}
