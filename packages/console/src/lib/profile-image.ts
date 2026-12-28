const AVATAR_ORIGINS = new Set([
  "https://lh3.googleusercontent.com",
  "https://avatars.githubusercontent.com",
]);

/** Do not make browser requests to arbitrary URLs from other people's profiles. */
export function profileImageOf(
  image: string | null | undefined,
): string | undefined {
  if (!image) return undefined;
  try {
    const url = new URL(image);
    return url.protocol === "https:" &&
      AVATAR_ORIGINS.has(url.origin) &&
      url.username === "" &&
      url.password === ""
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}
