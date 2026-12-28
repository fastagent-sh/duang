import { HttpMethodSchema, MetadataSchema, UsdSchema } from "@duang-ai/api";
import {
  CAPABILITY_ID_PATTERN,
  PROVIDER_ID_PATTERN,
} from "@duang-ai/engine/ids";
import type { InputFieldError } from "@duang-ai/engine/input";
import { parseAddress } from "@duang-ai/engine/match";
import { Schema, SchemaGetter } from "effect";
import { jsonObject } from "../lib/api-validation";

/** The team account to use, for a request, which names one provider. */
const account = Schema.optionalKey(
  Schema.String.check(Schema.isBetweenLength(1, 64)),
);

// What every kind of call may say besides what it calls.
const common = {
  max_cost_usd: Schema.optionalKey(
    Schema.Union([
      UsdSchema,
      Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
    ]),
  ),
  idempotency_key: Schema.optionalKey(
    Schema.String.check(Schema.isBetweenLength(1, 255)),
  ),
  metadata: Schema.optionalKey(MetadataSchema),
  include: Schema.optionalKey(
    Schema.Array(Schema.Literals(["data", "next_step"])).check(
      Schema.isMaxLength(2),
    ),
  ),
  wait_s: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 45 })),
  ),
};

const lowerTrimmed = <A extends string>(target: Schema.Codec<A, string>) =>
  Schema.String.pipe(
    Schema.decodeTo(target, {
      decode: SchemaGetter.transform((value: string) =>
        value.trim().toLowerCase(),
      ),
      encode: SchemaGetter.passthrough(),
    }),
  );

/** A call to a capability, which duang serves with an operation it chooses. */
const capabilityCall = Schema.Struct({
  capability: Schema.String.check(Schema.isPattern(CAPABILITY_ID_PATTERN)),
  input: jsonObject,
  routing: Schema.optionalKey(
    Schema.Struct({
      providers: Schema.optionalKey(
        Schema.Array(
          lowerTrimmed(Schema.String.check(Schema.isBetweenLength(1, 64))),
        ).check(Schema.isBetweenLength(1, 20), Schema.isUnique()),
      ),
      fallback: Schema.optionalKey(Schema.Boolean),
      allow_ignored_filters: Schema.optionalKey(
        Schema.Array(Schema.NonEmptyString).check(Schema.isMaxLength(20)),
      ),
    }),
  ),
  cursor: Schema.optionalKey(Schema.NonEmptyString),
  ...common,
});

export type CapabilityCallBody = typeof capabilityCall.Type;

/**
 * A native request: the provider's own request, sent with the team's credential. Only what the
 * call is recorded under is checked here, its method and address; the rest is the engine's to
 * check, against the provider the address belongs to, once the call is recorded.
 */
const nativeCall = Schema.Struct({
  request: Schema.Struct({
    method: HttpMethodSchema,
    url: Schema.String.check(
      Schema.isMaxLength(8192),
      Schema.makeFilter((url) => parseAddress(url) !== undefined),
    ),
    query: Schema.optionalKey(Schema.Unknown),
    headers: Schema.optionalKey(Schema.Unknown),
    body: Schema.optionalKey(Schema.Unknown),
    body_base64: Schema.optionalKey(Schema.Unknown),
  }),
  account,
  ...common,
});

export type NativeCallBody = typeof nativeCall.Type;

export type CallBody = CapabilityCallBody | NativeCallBody;

/**
 * The forms of `POST /v1/calls`: exactly one of `capability` and `request`. Decoded by target so
 * a second target, or anything only the other form takes, is refused as a field that does not
 * belong.
 */
export function decodeCallBody(input: unknown) {
  const target =
    typeof input === "object" &&
    input !== null &&
    !Array.isArray(input) &&
    Object.hasOwn(input, "request")
      ? nativeCall
      : capabilityCall;
  return Schema.decodeUnknownResult(target, {
    errors: "all",
    onExcessProperty: "error",
  })(input);
}

const uintFromString = (pattern: RegExp, min: number, max: number) =>
  Schema.String.check(Schema.isPattern(pattern)).pipe(
    Schema.decodeTo(
      Schema.Int.check(Schema.isBetween({ minimum: min, maximum: max })),
      {
        decode: SchemaGetter.transform((value: string) => Number(value)),
        encode: SchemaGetter.transform((value: number) => String(value)),
      },
    ),
  );

/**
 * What reading a call may ask for. Waiting for a call is not served yet, so it is checked and set
 * aside; guidance for the next step is.
 */
export const readQuery = Schema.Struct({
  wait_s: Schema.optionalKey(uintFromString(/^[0-9]{1,2}$/, 0, 60)),
  include: Schema.optionalKey(
    Schema.Union([
      Schema.Literal("next_step"),
      Schema.Array(Schema.Literal("next_step")),
    ]),
  ),
});

/** How many calls a page holds when the caller does not say, and the most it can hold. */
export const DEFAULT_PAGE = 20;
const MAX_PAGE = 100;

/** What listing calls may ask for. */
export const listQuery = Schema.Struct({
  limit: Schema.optionalKey(uintFromString(/^[0-9]{1,3}$/, 1, MAX_PAGE)),
  cursor: Schema.optionalKey(
    Schema.String.check(Schema.isBetweenLength(1, 4096)),
  ),
  state: Schema.optionalKey(
    lowerTrimmed(
      Schema.Literals([
        "succeeded",
        "no_result",
        "pending",
        "needs_user_action",
        "failed",
      ]),
    ),
  ),
  capability: Schema.optionalKey(
    lowerTrimmed(Schema.String.check(Schema.isPattern(CAPABILITY_ID_PATTERN))),
  ),
  provider: Schema.optionalKey(
    lowerTrimmed(Schema.String.check(Schema.isPattern(PROVIDER_ID_PATTERN))),
  ),
});

/**
 * Where the body is wrong, as JSON pointers. The problem is said in fixed words: an issue's own
 * message can quote the value, and a body can carry a key.
 */
export function invalidFields(error: Schema.SchemaError): InputFieldError[] {
  const fields = new Map<string, string>();
  const walk = (issue: unknown, path: readonly PropertyKey[]) => {
    if (issue === null || typeof issue !== "object") return;
    const node = issue as {
      readonly _tag?: string;
      readonly path?: readonly PropertyKey[];
      readonly issue?: unknown;
      readonly issues?: readonly unknown[];
    };
    if (node._tag === "Pointer" && Array.isArray(node.path)) {
      walk(node.issue, [...path, ...node.path]);
      return;
    }
    if (
      (node._tag === "Composite" || node._tag === "AnyOf") &&
      Array.isArray(node.issues) &&
      node.issues.length > 0
    ) {
      if (node._tag === "AnyOf") {
        // Record one problem at the union's location rather than every branch.
        record(path, "is invalid");
        return;
      }
      for (const child of node.issues) walk(child, path);
      return;
    }
    if (node._tag === "Encoding" && node.issue !== undefined) {
      walk(node.issue, path);
      return;
    }
    if (node._tag === "MissingKey") {
      record(path, "is required");
      return;
    }
    if (node._tag === "UnexpectedKey") {
      record(path, "is not allowed");
      return;
    }
    record(path, "is invalid");
  };
  const record = (path: readonly PropertyKey[], problem: string) => {
    const at = path
      .map(
        (key) => `/${String(key).replaceAll("~", "~0").replaceAll("/", "~1")}`,
      )
      .join("");
    if (!fields.has(at)) fields.set(at, problem);
  };
  walk(error.issue, []);
  return [...fields].map(([at, problem]) => ({ at, problem }));
}
