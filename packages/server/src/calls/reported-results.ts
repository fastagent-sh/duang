import { errorFields, type ReportFailure } from "../lib/diagnostics";
import type { ResultStore } from "./result-store";

/**
 * A store that reports a failure to keep content instead of throwing it. The caller is answered
 * with what the provider returned, and a later read finds the content gone, as it would after
 * retention; failing the call would hide a success that has already happened.
 */
export function reportedKeeping(
  results: ResultStore,
  report: ReportFailure,
): ResultStore {
  return {
    async put(teamId, callId, content) {
      try {
        await results.put(teamId, callId, content);
      } catch (error) {
        report("result_not_kept", { ...errorFields(error), teamId, callId });
      }
    },
    get: (teamId, callId) => results.get(teamId, callId),
  };
}
