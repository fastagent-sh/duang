import type { ResultStore } from "../../src/calls/result-store";

/** Keeps each call's content in memory, as JSON, the way a store outside the process would. */
export function memoryResults(): ResultStore {
  const kept = new Map<string, string>();
  const keyOf = (teamId: string, callId: string) =>
    JSON.stringify([teamId, callId]);
  return {
    async put(teamId, callId, content) {
      kept.set(keyOf(teamId, callId), JSON.stringify(content));
    },
    async get(teamId, callId) {
      const value = kept.get(keyOf(teamId, callId));
      return value === undefined ? undefined : JSON.parse(value);
    },
  };
}
