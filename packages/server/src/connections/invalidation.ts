import type { AuthorizationFailure } from "./connection";
import { ConnectionConflict, type ConnectionStore } from "./store";

// Two calls of a team marking the same connection at once is the only way to meet a conflict, and
// a reload settles it.
const ATTEMPTS = 3;

/** Marks a connection unusable, reloading and trying again when another change got in first. */
export async function invalidateConnection(
  connections: ConnectionStore,
  teamId: string,
  provider: string,
  connectionId: string,
  reason: AuthorizationFailure,
  now: () => number,
): Promise<void> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const current = await connections.load(teamId, provider);
    const change = current.invalidate(connectionId, reason, now());
    if (change === undefined) return;
    try {
      await connections.save(change);
      return;
    } catch (error) {
      if (!(error instanceof ConnectionConflict)) throw error;
    }
  }
}
