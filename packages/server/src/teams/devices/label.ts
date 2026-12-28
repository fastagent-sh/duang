export const LABEL_MAX = 64;
const UNNAMED = "Unnamed device";

/**
 * What a device calls itself, made fit to be shown. The device chose it, so it is text to show and
 * never a name to trust: control characters and runs of space are gone, and it is bounded.
 */
export function deviceLabel(said: string | undefined | null): string {
  const cleaned = (said ?? "")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed.
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned === ""
    ? UNNAMED
    : Array.from(cleaned).slice(0, LABEL_MAX).join("");
}
