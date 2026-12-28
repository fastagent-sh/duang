/**
 * Checks that a redirect target stays inside this console: a single-slash relative path, never a
 * protocol-relative address (`//...`), backslash path (`/\...`), or external URL.
 */
export function safeReturnPath(
  candidate: string | null | undefined,
): string | undefined {
  if (
    typeof candidate !== "string" ||
    !candidate.startsWith("/") ||
    /^\/[/\\]/.test(candidate)
  )
    return undefined;
  return candidate;
}

/**
 * Resolves where to send a person once signed in: `?next=` first (survives reloads and in-app
 * navigation between sign-in, sign-up and password reset), then `location.state.from`, else `/`.
 */
export function returnPathOf(location: {
  readonly search: string;
  readonly state: unknown;
}): string {
  const fromQuery = safeReturnPath(
    new URLSearchParams(location.search).get("next"),
  );
  if (fromQuery !== undefined) return fromQuery;
  const fromState = (
    location.state as { from?: { pathname: string; search?: string } } | null
  )?.from;
  if (fromState !== undefined) {
    const candidate = safeReturnPath(
      `${fromState.pathname}${fromState.search ?? ""}`,
    );
    if (candidate !== undefined) return candidate;
  }
  return "/";
}

/** Appends `next` to an internal route path when `next` is a safe non-root destination. */
export function withNext(
  path: string,
  next: string | null | undefined,
): string {
  const safe = safeReturnPath(next);
  if (safe === undefined || safe === "/") return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}next=${encodeURIComponent(safe)}`;
}
