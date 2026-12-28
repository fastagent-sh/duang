import { UsageError } from "./errors";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The hosted duang, which the command uses unless it is told of another server. */
export const DEFAULT_ORIGIN = "https://api.duang.ai";

/**
 * The origin of the duang server that credentials are for and are sent to, and nowhere else:
 * `--api-url`, then `DUANG_API_URL`, then the hosted duang. It is a plain `https` origin, or one
 * on this machine, where there is no one to overhear a key. An explicit empty `--api-url ""` is
 * refused, while an empty `DUANG_API_URL=""` is treated as unset.
 */
export function apiOrigin(
  env: Readonly<Record<string, string | undefined>>,
  given: string | undefined,
): string {
  if (given === "")
    throw new UsageError(
      "Say which server to use with DUANG_API_URL, or --api-url.",
    );
  const said =
    given ?? (env.DUANG_API_URL === "" ? undefined : env.DUANG_API_URL);
  if (said === undefined) return DEFAULT_ORIGIN;
  let url: URL;
  try {
    url = new URL(said);
  } catch {
    throw new UsageError(`${said} is not an address`);
  }
  if (
    url.protocol !== "https:" &&
    !(url.protocol === "http:" && LOOPBACK.has(url.hostname))
  )
    throw new UsageError(
      "The server must be reached over https; only a server on this machine may use http.",
    );
  if (
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search !== "" ||
    url.hash !== "" ||
    url.username !== "" ||
    url.password !== ""
  )
    throw new UsageError(
      "The server's address is its origin alone: no path, query or credentials.",
    );
  return url.origin;
}
