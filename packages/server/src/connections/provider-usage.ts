import type { ProviderUsage } from "../providers/custom/registry";
import type { ConnectionStore } from "./store";

/** A team relies on a provider while one of its connections to it is not deleted. */
export function connectionUsage(connections: ConnectionStore): ProviderUsage {
  return {
    async inUse(teamId, provider) {
      const sets = await connections.list(teamId);
      return sets.some(
        (set) =>
          set.provider === provider &&
          set.entries.some((entry) => entry.state.kind !== "deleted"),
      );
    },
  };
}
