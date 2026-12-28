import { useState } from "react";

/** Copies a value to the clipboard, and says whether that worked: `null` until it was tried. */
export function useCopy(value: string): {
  copied: "yes" | "no" | null;
  copy(): Promise<void>;
} {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  }
  return { copied, copy };
}
