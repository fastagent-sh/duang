import type { CallId, ResultContent } from "./result";

/**
 * Where what a provider returned is kept after the call that got it. It holds content and nothing
 * else, and lets it go on its own once the retention has passed: whether content is still
 * readable is the call's to say, not the store's.
 */
export interface ResultStore {
  /** Not keeping content must not fail the call that was answered with it. */
  put(teamId: string, callId: CallId, content: ResultContent): Promise<void>;
  /** Another team's content is the same as none. */
  get(teamId: string, callId: CallId): Promise<ResultContent | undefined>;
}
