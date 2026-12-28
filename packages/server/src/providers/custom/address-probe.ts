import type { AddressProbe } from "./registry";

const TIMEOUT_MS = 5000;

/**
 * A HEAD request with nothing attached: no credential, no body, no redirect followed. Any answer
 * means the address is there, and nothing of it is read or returned.
 */
export function headProbe(
  fetch: (request: Request) => Promise<Response>,
): AddressProbe {
  return {
    async reachable(url) {
      try {
        const response = await fetch(
          new Request(url, {
            method: "HEAD",
            redirect: "manual",
            signal: AbortSignal.timeout(TIMEOUT_MS),
          }),
        );
        await response.body?.cancel();
        return true;
      } catch {
        return false;
      }
    },
  };
}
