import { PROVIDER_KINDS, SUBJECTS, TOPICS } from "@duang-ai/engine/definition";
import { Schema } from "effect";

export const pattern = (regExp: RegExp) =>
  Schema.isPattern(regExp, {
    toJsonSchema: () => ({ pattern: regExp.source }),
  });

export const TopicSchema = Schema.Literals([...TOPICS]);
export type Topic = typeof TopicSchema.Type;

export const SubjectSchema = Schema.Literals([...SUBJECTS]);
export type Subject = typeof SubjectSchema.Type;

export const ProviderKindSchema = Schema.Literals(PROVIDER_KINDS).annotate({
  identifier: "ProviderKind",
  description:
    "`data`: the world's data, which the team's own key only pays for or opens, so one provider can stand for another; capabilities are served by these. `app`: the team's own thing at an app, such as its repositories or deployments, which only the team's own account reaches and can change.",
});
export type ProviderKind = typeof ProviderKindSchema.Type;

export const ProviderStateSchema = Schema.Literals([
  "connected",
  "stopped",
  "free",
  "deployment",
  "not_connected",
]).annotate({
  identifier: "ProviderState",
  description:
    "Whether a call to the provider can be made now, and with whose account. `connected`: the team's own account. `stopped`: the team's account stopped working; a person connects it again. `free`: it needs no account. `deployment`: this deployment's account, which charges the team. `not_connected`: not until the team connects an account; a call answers with a link to connect one.",
});
export type ProviderState = typeof ProviderStateSchema.Type;

export const CapabilityStateSchema = Schema.Literals([
  "ready",
  "needs_attention",
  "not_set_up",
]).annotate({
  identifier: "CapabilityState",
  description:
    "Whether a call to the capability can be served now. `ready`: yes. `needs_attention`: the team's account that would serve it first needs a person: it stopped working, or several are connected and none is the default. `not_set_up`: not until the team connects an account to a provider that serves it.",
});
export type CapabilityState = typeof CapabilityStateSchema.Type;

export const HttpMethodSchema = Schema.Literals([
  "GET",
  "HEAD",
  "OPTIONS",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);
export type HttpMethod = typeof HttpMethodSchema.Type;

export const JsonObjectSchema = Schema.Record(Schema.String, Schema.Unknown);
export type JsonObject = typeof JsonObjectSchema.Type;

export const UsdSchema = Schema.String.check(
  pattern(/^[0-9]+(?:\.[0-9]{1,6})?$/),
).annotate({
  identifier: "Usd",
  description:
    "USD, at most six decimal places; never a floating-point response amount.",
});
export type Usd = typeof UsdSchema.Type;

export const MetadataSchema = Schema.Record(
  Schema.String,
  Schema.String.check(Schema.isMaxLength(128)),
)
  .check(
    Schema.isMaxProperties(5),
    Schema.isPropertyNames(Schema.String.check(pattern(/^[a-z0-9_]{1,32}$/))),
  )
  .annotate({ identifier: "Metadata" });
export type Metadata = typeof MetadataSchema.Type;

export const ProviderAmountSchema = Schema.String.check(
  pattern(/^(?:0|[1-9][0-9]*)(?:\.[0-9]*[1-9])?$/),
).annotate({
  identifier: "ProviderAmount",
  description: "A decimal number, as precise as the provider said it.",
});
export type ProviderAmount = typeof ProviderAmountSchema.Type;

export const ProviderUnitSchema = Schema.String.check(
  pattern(/^[a-z][a-z_]*$/),
).annotate({
  identifier: "ProviderUnit",
  description:
    "What the provider counts its charge in: `usd`, or its own unit, such as `credits`.",
});
export type ProviderUnit = typeof ProviderUnitSchema.Type;

export const ProviderChargeSchema = Schema.Struct({
  provider: Schema.NonEmptyString,
  amount: ProviderAmountSchema,
  unit: ProviderUnitSchema,
}).annotate({ identifier: "ProviderCharge" });
export type ProviderCharge = typeof ProviderChargeSchema.Type;

export const PageRequestSchema = Schema.Struct({
  method: HttpMethodSchema,
  url: Schema.String.check(pattern(/^https:\/\//)),
  headers: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  body: Schema.optionalKey(Schema.Unknown),
}).annotate({
  identifier: "PageRequest",
  description:
    "A request as a caller sends it in `request`, without a credential.",
});
export type PageRequest = typeof PageRequestSchema.Type;

export const ProblemDetailsFields = {
  type: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  status: Schema.Int.check(Schema.isBetween({ minimum: 400, maximum: 599 })),
  detail: Schema.optionalKey(Schema.String),
};

export const ProblemDetailsSchema = Schema.StructWithRest(
  Schema.Struct(ProblemDetailsFields),
  [Schema.Record(Schema.String, Schema.Unknown)],
).annotate({ identifier: "ProblemDetails" });
export type ProblemDetails = typeof ProblemDetailsSchema.Type;

export const RefusalCodeSchema = Schema.Literals([
  "invalid_request",
  "unauthenticated",
  "invalid_origin",
  "not_found",
  "too_large",
  "gone",
  "forbidden",
  "not_recipient",
  "email_not_verified",
  "last_owner",
  "already_member",
  "already_invited",
  "limit_reached",
  "name_taken",
  "address_taken",
  "in_use",
  "unreachable",
  "too_many_requests",
]);

export const RefusalSchema = Schema.Struct({
  error: RefusalCodeSchema,
  field: Schema.optionalKey(Schema.String).annotate({
    description: "The field of the body that is wrong, when one is.",
  }),
  problem: Schema.optionalKey(Schema.String).annotate({
    description:
      "What is wrong, in words, where the error and the field are not enough.",
  }),
}).annotate({ identifier: "Refusal" });
export type Refusal = typeof RefusalSchema.Type;
