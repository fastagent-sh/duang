/** The prefixes tell a token from a team key, and a secret scanner what it has found. */
export const ACCESS_TOKEN_PREFIX = "duang_mcp_at_";
export const REFRESH_TOKEN_PREFIX = "duang_mcp_rt_";

/** Whether a bearer token is what an MCP client is given, and not a team key. */
export function isAccessToken(token: string): boolean {
  return token.startsWith(ACCESS_TOKEN_PREFIX);
}

/**
 * What of a token is kept: its SHA-256, so that a copy of the database holds nothing a client
 * could present. The same function finds a token that is presented, which is why it is written
 * here and not left to the provider's default.
 */
export async function hashToken(token: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
  );
  return btoa(String.fromCharCode(...digest))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
