import { serverOrigin } from "../lib/server-origin";

/** The address agents send their calls to: the server's, wherever the console is served. */
export function callUrl(): string {
  return `${serverOrigin()}/v1/calls`;
}
