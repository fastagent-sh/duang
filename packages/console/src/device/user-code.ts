/** A code as it is shown: in two halves, which is easier to compare with a terminal. */
export function shownCode(code: string): string {
  const plain = code.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return plain.length === 8 ? `${plain.slice(0, 4)}-${plain.slice(4)}` : plain;
}
