import { Result, Schema } from "effect";
import type { Context, ValidationTargets } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validator } from "hono/validator";

/** Any plain JSON object (rejecting arrays and primitives). */
export const jsonObject = Schema.Record(Schema.String, Schema.Unknown);

export type ValidationFailure = {
  readonly success: false;
  readonly error: Schema.SchemaError;
};

export type ValidationHook = (
  result: ValidationFailure,
  context: Context,
) => Response | Promise<Response>;

/**
 * Hono validation middleware powered by `effect/Schema`. Defaults to strict object decoding
 * (`onExcessProperty: "error"`) unless `excess: "ignore"` is passed.
 */
export function schemaValidator<
  Target extends keyof ValidationTargets,
  S extends Schema.Top & { readonly DecodingServices: never },
>(
  target: Target,
  schema: S,
  hook: ValidationHook = invalidBody,
  options?: { readonly excess?: "error" | "ignore" },
) {
  const decode = Schema.decodeUnknownResult(schema, {
    errors: "all",
    onExcessProperty: options?.excess ?? "error",
  });
  return validator(
    target,
    (value, context): S["Type"] | Response | Promise<Response> => {
      const parsed = decode(value);
      if (Result.isSuccess(parsed)) return parsed.success;
      return hook({ success: false, error: parsed.failure }, context);
    },
  );
}

const jsonHeader = Schema.Struct({
  "content-type": Schema.String.check(
    Schema.isPattern(/^application\/json(?:;|$)/i),
  ),
});

export const requireJson = schemaValidator(
  "header",
  jsonHeader,
  (_result, context) => context.json({ error: "invalid_request" }, 400),
  { excess: "ignore" },
);

export const limitBody = bodyLimit({
  maxSize: 16 * 1024,
  onError: (context) => context.json({ error: "too_large" }, 413),
});

export function firstIssueField(issue: unknown): string | undefined {
  if (issue === null || typeof issue !== "object") return undefined;
  const node = issue as {
    readonly _tag?: string;
    readonly path?: readonly PropertyKey[];
    readonly issue?: unknown;
    readonly issues?: readonly unknown[];
  };
  if (
    node._tag === "Pointer" &&
    Array.isArray(node.path) &&
    node.path.length > 0 &&
    typeof node.path[0] === "string"
  )
    return node.path[0];
  if (node.issue !== undefined) {
    const found = firstIssueField(node.issue);
    if (found !== undefined) return found;
  }
  if (Array.isArray(node.issues)) {
    for (const child of node.issues) {
      const found = firstIssueField(child);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

export function invalidBody(result: ValidationFailure, context: Context) {
  const field = firstIssueField(result.error.issue);
  return context.json(
    {
      error: "invalid_request",
      ...(field === undefined ? {} : { field }),
    },
    400,
  );
}
