import { HttpMethodSchema, TopicSchema } from "@duang-ai/api";
import { Schema, SchemaGetter } from "effect";

/** How many operations a page of `discover` lists unless it is asked for fewer or more. */
export const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/** A provider's name, as a path says it. */
export const PROVIDER_PATH = "[a-z][a-z0-9]*(?:-[a-z0-9]+)*";
/** An operation's name within its provider, as a path says it. */
export const OPERATION_PATH = "[a-z0-9]+(?:[.-][a-z0-9]+)*";
/** A capability's name: two or more lower-case words separated by dots. */
const CAPABILITY_PATH = "[a-z0-9]+(?:\\.[a-z0-9]+)+";

const limitSchema = Schema.String.check(Schema.isPattern(/^[0-9]{1,3}$/)).pipe(
  Schema.decodeTo(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_LIMIT })),
    {
      decode: SchemaGetter.transform((value: string) => Number(value)),
      encode: SchemaGetter.transform((value: number) => String(value)),
    },
  ),
);

const lowerTrimmed = <A extends string>(target: Schema.Codec<A, string>) =>
  Schema.String.pipe(
    Schema.decodeTo(target, {
      decode: SchemaGetter.transform((value: string) =>
        value.trim().toLowerCase(),
      ),
      encode: SchemaGetter.passthrough(),
    }),
  );

const upperTrimmed = <A extends string>(target: Schema.Codec<A, string>) =>
  Schema.String.pipe(
    Schema.decodeTo(target, {
      decode: SchemaGetter.transform((value: string) =>
        value.trim().toUpperCase(),
      ),
      encode: SchemaGetter.passthrough(),
    }),
  );

const providerId = lowerTrimmed(
  Schema.String.check(Schema.isPattern(new RegExp(`^${PROVIDER_PATH}$`))),
);

export const discoverQuery = Schema.Struct({
  topic: Schema.optionalKey(lowerTrimmed(TopicSchema)),
  provider: Schema.optionalKey(providerId),
  group: Schema.optionalKey(Schema.String.check(Schema.isBetweenLength(1, 80))),
  limit: Schema.optionalKey(limitSchema),
  cursor: Schema.optionalKey(
    Schema.String.check(Schema.isBetweenLength(1, 4096)),
  ),
}).check(
  // A group is a part of a provider, so it is nothing without one; a provider is not a part of a
  // topic, but under any number of them.
  Schema.makeFilter(
    (query) => query.group === undefined || query.provider !== undefined,
    { description: "A group needs a provider" },
  ),
  Schema.makeFilter(
    (query) => query.topic === undefined || query.provider === undefined,
    { description: "A topic is not asked with a provider" },
  ),
);

/** A capability (`people.email.find`) or an operation by its address (`api.hunter.io/v2/email-finder`). */
export const inspectQuery = Schema.Struct({
  id: Schema.String.check(
    Schema.isMaxLength(2048),
    Schema.isPattern(new RegExp(`^(?:${CAPABILITY_PATH}|[^\\s/]+/\\S*)$`)),
  ),
  method: Schema.optionalKey(upperTrimmed(HttpMethodSchema)),
});

export const accountsQuery = Schema.Struct({
  provider: Schema.optionalKey(providerId),
});
