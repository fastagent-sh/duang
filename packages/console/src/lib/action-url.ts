const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Returns a normalized URL only when it uses `https:`, or `http:` on loopback (matching
 * `apps/host/src/settings.ts`), and carries no embedded credentials.
 */
export function safeActionUrl(raw: string): string | undefined {
  try {
    const parsed = new URL(raw);
    if (parsed.username !== "" || parsed.password !== "") return undefined;
    return parsed.protocol === "https:" ||
      (parsed.protocol === "http:" && LOOPBACK.has(parsed.hostname))
      ? parsed.href
      : undefined;
  } catch {
    return undefined;
  }
}
