/**
 * Tells an operator that something failed, with only a closed set of facts. Driver and provider
 * errors carry connection details, row values and message text, so their `message` is never
 * passed; `errorFields` gives the error's name and short code instead.
 */
export type ReportFailure = (
  event: string,
  fields?: Readonly<Record<string, string | number | undefined>>,
) => void;

export function errorFields(error: unknown): {
  error: string;
  code?: string;
} {
  if (!(error instanceof Error)) return { error: "NonError" };
  // Drivers are wrapped by the query layer, so the SQLSTATE is on the cause, and Better Auth
  // puts its own code, a fixed vocabulary, on the body.
  const code = shortCode(error) ?? shortCode(error.cause) ?? bodyCode(error);
  return code === undefined
    ? { error: error.name }
    : { error: error.name, code };
}

function shortCode(error: unknown): string | undefined {
  if (!(error instanceof Error) || !("code" in error)) return undefined;
  return typeof error.code === "string" &&
    /^[A-Za-z0-9_]{1,32}$/.test(error.code)
    ? error.code
    : undefined;
}

function bodyCode(error: Error): string | undefined {
  const body = "body" in error ? error.body : undefined;
  const code =
    typeof body === "object" && body !== null && "code" in body
      ? body.code
      : undefined;
  return typeof code === "string" && /^[A-Z_]{1,80}$/.test(code)
    ? code
    : undefined;
}
