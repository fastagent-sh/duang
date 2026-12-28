import {
  InjectionSchema,
  OpenApiImportBodySchema,
} from "@duang-ai/api/management";
import { Schema } from "effect";
import { bodyLimit } from "hono/body-limit";

// Only the shape is checked here; the compiler decides whether it makes a provider.
// Unlike CustomProviderBodySchema (which requires >=1 inject), an empty inject array passes shape
// checking so the custom-provider domain rules can report the specific provider validation error.
export const customProviderBody = Schema.Struct({
  name: Schema.String.check(Schema.isBetweenLength(1, 64)),
  base_url: Schema.String.check(Schema.isBetweenLength(1, 2048)),
  fields: Schema.optionalKey(
    Schema.Array(Schema.String.check(Schema.isBetweenLength(1, 32))).check(
      Schema.isMaxLength(8),
    ),
  ),
  inject: Schema.Array(InjectionSchema).check(Schema.isMaxLength(8)),
});

/** An OpenAPI document is larger than any other body, though not as large as the largest. */
export const limitDocument = bodyLimit({
  maxSize: 10 * 1024 * 1024,
  onError: (context) => context.json({ error: "too_large" }, 413),
});

// The document is read by the engine, which says what is wrong with it.
export const importBody = OpenApiImportBodySchema;
