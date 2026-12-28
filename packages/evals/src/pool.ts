import { once } from "node:events";
import { Pool, type PoolClient } from "pg";

/** A pool that can be closed all the way. */
export interface ClosablePool {
  readonly pool: Pool;
  /**
   * Ends the pool and waits until every connection it made is closed. `pool.end()` alone resolves
   * once its clients have been told to end, with their sockets still open; a database dropped then
   * ends them from its side, and each says so as an error that nothing listens for.
   */
  close(): Promise<void>;
}

export function closablePool(
  connectionString: string,
  onError: (error: Error) => void,
): ClosablePool {
  const pool = new Pool({ connectionString });
  const clients: PoolClient[] = [];
  pool.on("connect", (client) => clients.push(client));
  // An idle connection that drops is replaced by the pool, and must not end the process.
  pool.on("error", onError);
  return {
    pool,
    async close() {
      await pool.end();
      await Promise.all(
        clients
          .filter((client) => !client.connection.stream.destroyed)
          .map((client) => once(client.connection.stream, "close")),
      );
    },
  };
}
