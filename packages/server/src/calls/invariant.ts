export function nonBlank(value: string, field: string): void {
  if (typeof value !== "string" || value.trim() === "")
    throw new Error(`Invalid ${field}`);
}

export function timestamp(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error("Invalid timestamp");
}
