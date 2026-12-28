let apiOrigin: string | undefined;

/**
 * Where the server is, when it is not where the console is served from: `https://api.example.com`
 * for a console at `https://dash.example.com`. Then every request goes there and takes the
 * person's cookie with it, which the server allows only for the origin it was told the console
 * has. Without it the server is the console's own origin, and a request is a path.
 */
export function setApiOrigin(origin: string | undefined): void {
  if (origin === undefined || origin === "") {
    apiOrigin = undefined;
    return;
  }
  // A path or a trailing slash would put every request somewhere else than it was meant for.
  if (new URL(origin).origin !== origin)
    throw new Error(
      "The server's address must be an origin: no path, no slash",
    );
  apiOrigin = origin;
}

/** The server's address, when the console was told it. */
export function configuredApiOrigin(): string | undefined {
  return apiOrigin;
}

/** The origin agents and the console's requests go to: the server's, wherever the console is. */
export function serverOrigin(): string {
  return (
    apiOrigin ?? (typeof window === "undefined" ? "" : window.location.origin)
  );
}
