import { CALL_ID_PATTERN, CAPABILITY_ID_PATTERN } from "@duang-ai/engine/ids";
import { Schema } from "effect";
import {
  HttpMethodSchema,
  JsonObjectSchema,
  MetadataSchema,
  PageRequestSchema,
  ProblemDetailsFields,
  ProviderAmountSchema,
  ProviderChargeSchema,
  ProviderUnitSchema,
  pattern,
  UsdSchema,
} from "./shared";

const HttpsUrlSchema = Schema.String.check(pattern(/^https:\/\//));
// Console action links (connect, top up) use `appOrigin`, which may be `http://` only on loopback
// (matching `apps/host/src/settings.ts`).
const ActionUrlSchema = Schema.String.check(
  pattern(
    /^(?:https:\/\/|http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$))/,
  ),
);
const OperationIdSchema = Schema.String.check(pattern(/^[^\s/]+\/\S*$/));
const CallIdWireSchema = Schema.String.check(pattern(CALL_ID_PATTERN));
const CapabilityNameWireSchema = Schema.String.check(
  pattern(CAPABILITY_ID_PATTERN),
);
const QueryScalarSchema = Schema.Union([
  Schema.String,
  Schema.Finite,
  Schema.Boolean,
]);

export const NativeRequestSchema = Schema.Struct({
  method: HttpMethodSchema,
  url: HttpsUrlSchema,
  query: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Union([QueryScalarSchema, Schema.Array(QueryScalarSchema)]),
    ),
  ),
  headers: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  body: Schema.optionalKey(Schema.Unknown),
  body_base64: Schema.optionalKey(Schema.String),
})
  .check(
    Schema.makeFilter(
      (req) => !(req.body !== undefined && req.body_base64 !== undefined),
      {
        description: "body and body_base64 are mutually exclusive",
        toJsonSchema: () => ({ not: { required: ["body", "body_base64"] } }),
      },
    ),
  )
  .annotate({
    identifier: "NativeRequest",
    description:
      "No supplier credentials or routing headers. A request writes unless its address matches an operation that reads, or its method is GET, HEAD or OPTIONS; a write needs an `idempotency_key`.",
  });
export type NativeRequest = typeof NativeRequestSchema.Type;

export const RoutingSchema = Schema.Struct({
  providers: Schema.optionalKey(
    Schema.Array(Schema.NonEmptyString).check(Schema.isUnique()),
  ),
  fallback: Schema.optionalKey(Schema.Boolean),
  allow_ignored_filters: Schema.optionalKey(
    Schema.Array(Schema.NonEmptyString).check(Schema.isUnique()),
  ),
}).annotate({ identifier: "Routing" });
export type Routing = typeof RoutingSchema.Type;

const CommonCallFields = {
  max_cost_usd: Schema.optionalKey(
    Schema.Union([
      UsdSchema,
      Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
    ]),
  ).annotate({
    description:
      "Per-page limit across all attempts. Defaults to the team's limit (initially USD 1).",
  }),
  idempotency_key: Schema.optionalKey(Schema.NonEmptyString).annotate({
    description:
      "Team-scoped for 24 hours. Repeats return the recorded call, including input failures and ended user actions; different input is rejected. After user action, start a new call with a new key. Required for a call that writes: an operation whose `effect` is `write`, or a native request that writes.",
  }),
  include: Schema.optionalKey(
    Schema.Array(Schema.Literals(["data", "next_step"])).check(
      Schema.isUnique(),
    ),
  ),
  wait_s: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 45 })),
  ).annotate({
    description:
      "Maximum seconds POST /v1/calls waits inline for an asynchronous task before returning 202 pending (0-45, default 25). Pass 0 to return immediately once accepted.",
  }),
  metadata: Schema.optionalKey(MetadataSchema),
};

export const CapabilityCallSchema = Schema.Struct({
  ...CommonCallFields,
  capability: CapabilityNameWireSchema,
  input: JsonObjectSchema,
  routing: Schema.optionalKey(RoutingSchema),
  cursor: Schema.optionalKey(Schema.NonEmptyString).annotate({
    description:
      "The `next_cursor` of a result: the page after it, of the provider that gave it, for the same `capability` and `input`.",
  }),
}).annotate({ identifier: "CapabilityCall" });
export type CapabilityCall = typeof CapabilityCallSchema.Type;

export const NativeCallSchema = Schema.Struct({
  ...CommonCallFields,
  request: NativeRequestSchema,
  account: Schema.optionalKey(Schema.NonEmptyString).annotate({
    description:
      "The team account id to use for this provider. Omit when the team has one account or a manually chosen default.",
  }),
}).annotate({ identifier: "NativeCall" });
export type NativeCall = typeof NativeCallSchema.Type;

export const CallRequestSchema = Schema.Union([
  CapabilityCallSchema,
  NativeCallSchema,
]).annotate({ identifier: "CallRequest" });
export type CallRequest = typeof CallRequestSchema.Type;

export const RequestEchoSchema = Schema.Struct({
  method: Schema.NonEmptyString,
  url: Schema.String.check(
    pattern(/^https:\/\/[^/?#@]+(?:\/[^?#]*)?$/),
  ).annotate({
    description: "No query, fragment or user information is ever echoed.",
  }),
}).annotate({ identifier: "RequestEcho" });
export type RequestEcho = typeof RequestEchoSchema.Type;

const CapabilityTargetFields = {
  capability: CapabilityNameWireSchema,
};

const NativeTargetFields = {
  request: RequestEchoSchema,
  provider: Schema.optionalKey(Schema.NonEmptyString),
  operation: Schema.optionalKey(OperationIdSchema),
};

export const CostSchema = Schema.Struct({
  charged_usd: UsdSchema,
  balance_usd: Schema.optionalKey(UsdSchema).annotate({
    description: "Omitted on deployments without a wallet.",
  }),
  provider_charges: Schema.optionalKey(Schema.Array(ProviderChargeSchema)),
}).annotate({ identifier: "Cost" });
export type Cost = typeof CostSchema.Type;

export const PendingCostSchema = Schema.Struct({
  charged_usd: UsdSchema,
  reserved_usd: UsdSchema,
  balance_usd: Schema.optionalKey(UsdSchema),
  provider_charges: Schema.optionalKey(Schema.Array(ProviderChargeSchema)),
}).annotate({ identifier: "PendingCost" });
export type PendingCost = typeof PendingCostSchema.Type;

export const ServedBySchema = Schema.Union([
  Schema.Struct({
    provider: Schema.NonEmptyString,
    operation: Schema.optionalKey(OperationIdSchema),
    credential: Schema.Literal("connection"),
    connection: Schema.NonEmptyString,
    account: Schema.optionalKey(Schema.String),
    ignored_filters: Schema.optionalKey(
      Schema.Array(Schema.NonEmptyString).check(Schema.isUnique()),
    ),
  }),
  Schema.Struct({
    provider: Schema.NonEmptyString,
    operation: Schema.optionalKey(OperationIdSchema),
    credential: Schema.Literals(["duang", "anonymous"]),
    ignored_filters: Schema.optionalKey(
      Schema.Array(Schema.NonEmptyString).check(Schema.isUnique()),
    ),
  }),
]).annotate({ identifier: "ServedBy" });
export type ServedBy = typeof ServedBySchema.Type;

export const CallErrorCodeSchema = Schema.Literals([
  "invalid_input",
  "unknown_operation",
  "unknown_provider",
  "provider_rejected",
  "cost_limit_exceeded",
  "not_priced",
  "provider_unavailable",
  "all_providers_failed",
  "rate_limited",
  "idempotency_conflict",
  "internal_error",
  "not_permitted",
  "outcome_unknown",
  "call_expired",
]);
export type CallErrorCode = typeof CallErrorCodeSchema.Type;

export const AttemptSchema = Schema.Struct({
  provider: Schema.NonEmptyString,
  state: Schema.Literals([
    "succeeded",
    "no_result",
    "failed",
    "unknown",
    "expired",
    "pending",
  ]),
  charged_usd: UsdSchema,
  error: Schema.optionalKey(
    CallErrorCodeSchema.annotate({
      description:
        "Why the attempt failed, as an error `code`. A call that ends `all_providers_failed` says here why each provider failed.",
    }),
  ),
  provider_charge: Schema.optionalKey(
    Schema.Struct({
      amount: ProviderAmountSchema,
      unit: ProviderUnitSchema,
    }),
  ),
}).annotate({ identifier: "Attempt" });
export type Attempt = typeof AttemptSchema.Type;

export const ProviderHttpSchema = Schema.Struct({
  status: Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 599 })),
  headers: Schema.Record(Schema.String, Schema.String),
}).annotate({ identifier: "ProviderHttp" });
export type ProviderHttp = typeof ProviderHttpSchema.Type;

export const DownloadSchema = Schema.Struct({
  url: HttpsUrlSchema,
  expires_at: Schema.NonEmptyString,
}).annotate({ identifier: "Download" });
export type Download = typeof DownloadSchema.Type;

const TruncatedSchema = Schema.Struct({
  returned: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  total: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  download_url: HttpsUrlSchema,
});

export const FieldErrorSchema = Schema.Struct({
  at: Schema.String.check(pattern(/^(?:\/.*)?$/)),
  problem: Schema.NonEmptyString,
  allowed_values: Schema.optionalKey(Schema.Array(Schema.Unknown)),
}).annotate({ identifier: "FieldError" });
export type FieldError = typeof FieldErrorSchema.Type;

export const CallErrorSchema = Schema.Struct({
  code: CallErrorCodeSchema,
  recovery: Schema.Literals([
    "fix_input",
    "retry",
    "switch_provider",
    "ask_human",
    "check_outcome",
  ]),
  scope: Schema.Literals(["request", "provider", "duang"]),
  charged: Schema.Boolean,
  retry_after_s: Schema.optionalKey(
    Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  ),
  fields: Schema.optionalKey(Schema.Array(FieldErrorSchema)),
  alternatives: Schema.optionalKey(
    Schema.Array(Schema.NonEmptyString).check(Schema.isUnique()),
  ),
  did_you_mean: Schema.optionalKey(
    Schema.Array(Schema.NonEmptyString).check(Schema.isUnique()),
  ),
  provider_status: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 599 })),
  ),
  provider_response: Schema.optionalKey(Schema.Unknown),
}).annotate({ identifier: "CallError" });
export type CallError = typeof CallErrorSchema.Type;

export const UserActionSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("top_up"),
    url: ActionUrlSchema,
    expires_at: Schema.NonEmptyString,
  }),
  Schema.Struct({
    kind: Schema.Literal("connect_account"),
    url: ActionUrlSchema,
    expires_at: Schema.NonEmptyString,
    provider: Schema.NonEmptyString,
    connection: Schema.optionalKey(Schema.NonEmptyString),
    reason: Schema.optionalKey(
      Schema.Literals([
        "credential_refused",
        "authorization_revoked",
        "missing_scopes",
        "expired",
        "deleted",
      ]).annotate({
        description:
          "Why the team's connected account cannot be used: the provider refused its key (`credential_refused`) or revoked its authorization (`authorization_revoked`), the authorization lacks scopes the call needs (`missing_scopes`), it has expired (`expired`), or it was deleted (`deleted`). Absent when the team has connected no account to the provider.",
      }),
    ),
  }),
]).annotate({
  identifier: "UserAction",
  description:
    "The call has ended and never resumes. Complete the action and start a new call with a new idempotency key.",
});
export type UserAction = typeof UserActionSchema.Type;

const BaseResultFields = {
  call_id: CallIdWireSchema,
  metadata: Schema.optionalKey(MetadataSchema),
  cost: CostSchema,
  attempts: Schema.optionalKey(Schema.Array(AttemptSchema)),
  next_step: Schema.optionalKey(JsonObjectSchema),
};

const BaseSummaryFields = {
  call_id: CallIdWireSchema,
  created_at: Schema.NonEmptyString,
  finished_at: Schema.optionalKey(Schema.NonEmptyString),
  metadata: Schema.optionalKey(MetadataSchema),
  cost: CostSchema,
  attempts: Schema.optionalKey(Schema.Array(AttemptSchema)),
};

export const CapabilitySucceededSchema = Schema.Struct({
  ...BaseResultFields,
  ...CapabilityTargetFields,
  state: Schema.Literal("succeeded"),
  served_by: ServedBySchema,
  output: Schema.Unknown,
  data: Schema.optionalKey(Schema.Unknown),
  next_cursor: Schema.optionalKey(Schema.NullOr(Schema.String)).annotate({
    description:
      "For a provider that pages: the `cursor` of the call for the page after this one, or `null` on the last page. Absent when the provider that answered does not page, which says nothing of whether there is more.",
  }),
  download: Schema.optionalKey(DownloadSchema),
  truncated: Schema.optionalKey(TruncatedSchema),
}).annotate({ identifier: "CapabilitySucceeded" });

export const CapabilityDownloadSucceededSchema = Schema.Struct({
  ...BaseResultFields,
  ...CapabilityTargetFields,
  state: Schema.Literal("succeeded"),
  served_by: ServedBySchema,
  download: DownloadSchema,
  output: Schema.optionalKey(Schema.Unknown),
  data: Schema.optionalKey(Schema.Unknown),
  truncated: Schema.optionalKey(TruncatedSchema),
}).annotate({ identifier: "CapabilityDownloadSucceeded" });

export const NativeWarningSchema = Schema.Struct({
  code: Schema.Literals([
    "unknown_parameter",
    "invalid_enum",
    "out_of_range",
    "invalid_type",
    "invalid_format",
    "missing_required",
    "schema_mismatch",
    "automatic_pagination_unavailable",
  ]),
  at: Schema.String.check(
    pattern(/^\/request(?:\/(?:[^~/]|~[01])*)*$/),
  ).annotate({
    description:
      "JSON Pointer to a safe declared request path, never an undeclared key or parameter value.",
  }),
  message: Schema.NonEmptyString,
}).annotate({ identifier: "NativeWarning" });
export type NativeWarning = typeof NativeWarningSchema.Type;

const NativeWarnings = Schema.optionalKey(
  Schema.Array(NativeWarningSchema),
).annotate({
  description: "Non-blocking hints for native requests using your own account.",
});

const NativeResultFields = {
  ...NativeTargetFields,
  warnings: NativeWarnings,
};

export const NativeSucceededSchema = Schema.Struct({
  ...BaseResultFields,
  ...NativeResultFields,
  state: Schema.Literal("succeeded"),
  served_by: ServedBySchema,
  http: ProviderHttpSchema,
  data: Schema.optionalKey(Schema.Unknown),
  next_page: Schema.optionalKey(Schema.NullOr(PageRequestSchema)),
  download: Schema.optionalKey(DownloadSchema),
  truncated: Schema.optionalKey(TruncatedSchema),
}).annotate({ identifier: "NativeSucceeded" });

export const ExpiredSucceededSchema = Schema.Union([
  Schema.Struct({
    ...BaseResultFields,
    ...CapabilityTargetFields,
    state: Schema.Literal("succeeded"),
    served_by: ServedBySchema,
    result_expired: Schema.Literal(true),
  }),
  Schema.Struct({
    ...BaseResultFields,
    ...NativeResultFields,
    state: Schema.Literal("succeeded"),
    served_by: ServedBySchema,
    result_expired: Schema.Literal(true),
  }),
]).annotate({ identifier: "ExpiredSucceeded" });

export const SucceededSchema = Schema.Union([
  CapabilitySucceededSchema,
  CapabilityDownloadSucceededSchema,
  NativeSucceededSchema,
  ExpiredSucceededSchema,
]).annotate({ identifier: "Succeeded" });

export const NoResultSchema = Schema.Union([
  Schema.Struct({
    ...BaseResultFields,
    ...CapabilityTargetFields,
    state: Schema.Literal("no_result"),
    served_by: ServedBySchema,
  }),
  Schema.Struct({
    ...BaseResultFields,
    ...NativeResultFields,
    state: Schema.Literal("no_result"),
    served_by: ServedBySchema,
  }),
]).annotate({ identifier: "NoResult" });

export const PendingSchema = Schema.Union([
  Schema.Struct({
    call_id: CallIdWireSchema,
    metadata: Schema.optionalKey(MetadataSchema),
    cost: PendingCostSchema,
    attempts: Schema.optionalKey(Schema.Array(AttemptSchema)),
    next_step: Schema.optionalKey(JsonObjectSchema),
    ...CapabilityTargetFields,
    state: Schema.Literal("pending"),
    poll_after_s: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    expires_at: Schema.NonEmptyString,
    data: Schema.optionalKey(Schema.Unknown),
  }),
  Schema.Struct({
    call_id: CallIdWireSchema,
    metadata: Schema.optionalKey(MetadataSchema),
    cost: PendingCostSchema,
    attempts: Schema.optionalKey(Schema.Array(AttemptSchema)),
    next_step: Schema.optionalKey(JsonObjectSchema),
    ...NativeResultFields,
    state: Schema.Literal("pending"),
    poll_after_s: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    expires_at: Schema.NonEmptyString,
    http: Schema.optionalKey(ProviderHttpSchema),
    data: Schema.optionalKey(Schema.Unknown),
  }),
]).annotate({ identifier: "Pending" });
export type Pending = typeof PendingSchema.Type;

export const NeedsUserActionSchema = Schema.Union([
  Schema.Struct({
    ...BaseResultFields,
    ...CapabilityTargetFields,
    state: Schema.Literal("needs_user_action"),
    user_action: UserActionSchema,
  }),
  Schema.Struct({
    ...BaseResultFields,
    ...NativeResultFields,
    state: Schema.Literal("needs_user_action"),
    user_action: UserActionSchema,
  }),
]).annotate({ identifier: "NeedsUserAction" });

export const FailedSchema = Schema.Union([
  Schema.Struct({
    ...BaseResultFields,
    ...CapabilityTargetFields,
    state: Schema.Literal("failed"),
    error: CallErrorSchema,
  }),
  Schema.Struct({
    ...BaseResultFields,
    ...NativeResultFields,
    state: Schema.Literal("failed"),
    error: CallErrorSchema,
  }),
]).annotate({ identifier: "Failed" });

export const CallResultSchema = Schema.Union([
  SucceededSchema,
  NoResultSchema,
  PendingSchema,
  NeedsUserActionSchema,
  FailedSchema,
]).annotate({ identifier: "CallResult" });
export type CallResult = typeof CallResultSchema.Type;

const OptionalTargetFields = {
  warnings: NativeWarnings,
  capability: Schema.optionalKey(CapabilityNameWireSchema),
  request: Schema.optionalKey(RequestEchoSchema),
  provider: Schema.optionalKey(Schema.NonEmptyString),
  operation: Schema.optionalKey(OperationIdSchema),
};

export const FailedProblemSchema = Schema.Struct({
  ...ProblemDetailsFields,
  ...BaseResultFields,
  ...OptionalTargetFields,
  state: Schema.Literal("failed"),
  error: CallErrorSchema,
}).annotate({ identifier: "FailedProblem" });

export const UserActionProblemSchema = Schema.Struct({
  ...ProblemDetailsFields,
  ...BaseResultFields,
  ...OptionalTargetFields,
  state: Schema.Literal("needs_user_action"),
  user_action: UserActionSchema,
}).annotate({ identifier: "UserActionProblem" });

export const CallProblemSchema = Schema.Union([
  FailedProblemSchema,
  UserActionProblemSchema,
]).annotate({ identifier: "CallProblem" });
export type CallProblem = typeof CallProblemSchema.Type;

export function makeCallSummarySchemas<
  const Extra extends Schema.Struct.Fields,
>(extra: Extra) {
  const SucceededSummary = Schema.Union([
    Schema.Struct({
      ...BaseSummaryFields,
      ...extra,
      ...CapabilityTargetFields,
      state: Schema.Literal("succeeded"),
      served_by: ServedBySchema,
    }),
    Schema.Struct({
      ...BaseSummaryFields,
      ...extra,
      ...NativeTargetFields,
      state: Schema.Literal("succeeded"),
      served_by: ServedBySchema,
    }),
  ]).annotate({ identifier: "SucceededSummary" });

  const NoResultSummary = Schema.Union([
    Schema.Struct({
      ...BaseSummaryFields,
      ...extra,
      ...CapabilityTargetFields,
      state: Schema.Literal("no_result"),
      served_by: ServedBySchema,
    }),
    Schema.Struct({
      ...BaseSummaryFields,
      ...extra,
      ...NativeTargetFields,
      state: Schema.Literal("no_result"),
      served_by: ServedBySchema,
    }),
  ]).annotate({ identifier: "NoResultSummary" });

  const PendingSummary = Schema.Union([
    Schema.Struct({
      call_id: CallIdWireSchema,
      created_at: Schema.NonEmptyString,
      finished_at: Schema.optionalKey(Schema.NonEmptyString),
      metadata: Schema.optionalKey(MetadataSchema),
      cost: PendingCostSchema,
      attempts: Schema.optionalKey(Schema.Array(AttemptSchema)),
      ...extra,
      ...CapabilityTargetFields,
      state: Schema.Literal("pending"),
      expires_at: Schema.NonEmptyString,
    }),
    Schema.Struct({
      call_id: CallIdWireSchema,
      created_at: Schema.NonEmptyString,
      finished_at: Schema.optionalKey(Schema.NonEmptyString),
      metadata: Schema.optionalKey(MetadataSchema),
      cost: PendingCostSchema,
      attempts: Schema.optionalKey(Schema.Array(AttemptSchema)),
      ...extra,
      ...NativeTargetFields,
      state: Schema.Literal("pending"),
      expires_at: Schema.NonEmptyString,
    }),
  ]).annotate({ identifier: "PendingSummary" });

  const NeedsUserActionSummary = Schema.Union([
    Schema.Struct({
      ...BaseSummaryFields,
      ...extra,
      ...CapabilityTargetFields,
      state: Schema.Literal("needs_user_action"),
      user_action: UserActionSchema,
    }),
    Schema.Struct({
      ...BaseSummaryFields,
      ...extra,
      ...NativeTargetFields,
      state: Schema.Literal("needs_user_action"),
      user_action: UserActionSchema,
    }),
  ]).annotate({ identifier: "NeedsUserActionSummary" });

  const FailedSummary = Schema.Union([
    Schema.Struct({
      ...BaseSummaryFields,
      ...extra,
      ...CapabilityTargetFields,
      state: Schema.Literal("failed"),
      error: CallErrorSchema,
    }),
    Schema.Struct({
      ...BaseSummaryFields,
      ...extra,
      ...NativeTargetFields,
      state: Schema.Literal("failed"),
      error: CallErrorSchema,
    }),
  ]).annotate({ identifier: "FailedSummary" });

  const CallSummary = Schema.Union([
    SucceededSummary,
    NoResultSummary,
    PendingSummary,
    NeedsUserActionSummary,
    FailedSummary,
  ]).annotate({ identifier: "CallSummary" });

  const CallList = Schema.Struct({
    calls: Schema.Array(CallSummary),
    next: Schema.NullOr(Schema.String),
  }).annotate({ identifier: "CallList" });

  return {
    SucceededSummary,
    NoResultSummary,
    PendingSummary,
    NeedsUserActionSummary,
    FailedSummary,
    CallSummary,
    CallList,
  };
}

const publicSummaries = makeCallSummarySchemas({});
export const SucceededSummarySchema = publicSummaries.SucceededSummary;
export const NoResultSummarySchema = publicSummaries.NoResultSummary;
export const PendingSummarySchema = publicSummaries.PendingSummary;
export const NeedsUserActionSummarySchema =
  publicSummaries.NeedsUserActionSummary;
export const FailedSummarySchema = publicSummaries.FailedSummary;
export const CallSummarySchema = publicSummaries.CallSummary;
export type CallSummary = typeof CallSummarySchema.Type;
export const CallListSchema = publicSummaries.CallList;
export type CallList = typeof CallListSchema.Type;

export const DryRunUserActionSchema = Schema.Struct({
  kind: Schema.Literal("connect_account"),
  provider: Schema.NonEmptyString,
  connection: Schema.optionalKey(Schema.NonEmptyString),
  reason: Schema.optionalKey(
    Schema.Literals([
      "expired",
      "authorization_revoked",
      "credential_refused",
      "missing_scopes",
      "no_connection",
    ]),
  ),
}).annotate({ identifier: "DryRunUserAction" });
export type DryRunUserAction = typeof DryRunUserActionSchema.Type;

export const DryRunResultSchema = Schema.Struct({
  ok: Schema.Literal(true),
  kind: Schema.Literals(["capability", "request"]),
  capability: Schema.optionalKey(CapabilityNameWireSchema),
  provider: Schema.NonEmptyString,
  operation: Schema.optionalKey(OperationIdSchema),
  method: Schema.optionalKey(HttpMethodSchema),
  effect: Schema.Literals(["read", "write"]),
  access: Schema.Literals([
    "free",
    "team_account",
    "deployment_account",
    "connect_first",
    "reconnect_first",
  ]),
  account: Schema.optionalKey(Schema.NonEmptyString),
  estimated_max_cost_usd: UsdSchema,
  fallback_providers: Schema.optionalKey(Schema.Array(Schema.NonEmptyString)),
  ignored_filters: Schema.optionalKey(Schema.Array(Schema.NonEmptyString)),
  needs_user_action: Schema.optionalKey(DryRunUserActionSchema),
  warnings: NativeWarnings,
}).annotate({
  identifier: "DryRunResult",
  description:
    "Pre-flight validation, routing, credential resolution, and cost estimate without sending any upstream request or recording a call.",
});
export type DryRunResult = typeof DryRunResultSchema.Type;
