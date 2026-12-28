import { CALL_ID_PATTERN, PROVIDER_ID_PATTERN } from "@duang-ai/engine/ids";
import { Schema } from "effect";
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import {
  CallListSchema,
  CallProblemSchema,
  CallRequestSchema,
  CallResultSchema,
  DryRunResultSchema,
  PendingSchema,
} from "./schemas/calls";
import {
  AccountConnectRequestSchema,
  AccountConnectResponseSchema,
  AccountListSchema,
  DiscoverResultSchema,
  InspectResultSchema,
} from "./schemas/discovery";
import {
  HttpMethodSchema,
  ProblemDetailsSchema,
  pattern,
  TopicSchema,
} from "./schemas/shared";

const CallProblemJson = CallProblemSchema.pipe(
  HttpApiSchema.asJson({ contentType: "application/problem+json" }),
);
const ProblemDetailsJson = ProblemDetailsSchema.pipe(
  HttpApiSchema.asJson({ contentType: "application/problem+json" }),
);

const UnauthenticatedErrorSchema = Schema.Struct({
  error: Schema.Literal("unauthenticated"),
});
const NotFoundErrorSchema = Schema.Struct({
  error: Schema.Literal("not_found"),
  did_you_mean: Schema.optionalKey(
    Schema.Array(Schema.NonEmptyString).check(Schema.isUnique()).annotate({
      description:
        "The ids closest to the one asked for, of what the team can call, to choose from; never one taken in its place.",
    }),
  ),
});

const callProblem = (code: number) =>
  CallProblemJson.pipe(HttpApiSchema.status(code));

const callsGroup = HttpApiGroup.make("calls").add(
  HttpApiEndpoint.post("create", "/v1/calls", {
    headers: {
      "idempotency-key": Schema.optionalKey(
        Schema.String.check(Schema.isBetweenLength(1, 255)).annotate({
          description:
            "Optional HTTP header alternative to body `idempotency_key` (1-255 characters). Must match body `idempotency_key` if both are supplied.",
        }),
      ),
    },
    payload: CallRequestSchema,
    success: [CallResultSchema, PendingSchema.pipe(HttpApiSchema.status(202))],
    error: [
      callProblem(400),
      callProblem(401),
      callProblem(402),
      callProblem(403),
      callProblem(404),
      callProblem(409),
      callProblem(422),
      callProblem(429),
      callProblem(500),
      callProblem(503),
      callProblem(504),
    ],
  }),
  HttpApiEndpoint.post("dryRun", "/v1/calls/dry-run", {
    payload: CallRequestSchema,
    success: DryRunResultSchema,
    error: [
      callProblem(400),
      callProblem(401),
      callProblem(404),
      callProblem(422),
      callProblem(500),
    ],
  }),
  HttpApiEndpoint.get("list", "/v1/calls", {
    query: {
      limit: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
      ),
      cursor: Schema.optionalKey(
        Schema.String.check(Schema.isBetweenLength(1, 4096)).annotate({
          description: "The `next` of the page before.",
        }),
      ),
      state: Schema.optionalKey(
        Schema.Literals([
          "succeeded",
          "no_result",
          "pending",
          "needs_user_action",
          "failed",
        ]).annotate({
          description: "Only list calls in this state.",
        }),
      ),
      capability: Schema.optionalKey(
        Schema.String.check(pattern(/^[a-z0-9]+(?:\.[a-z0-9]+)+$/)).annotate({
          description: "Only list calls to this capability id.",
        }),
      ),
      provider: Schema.optionalKey(
        Schema.String.check(pattern(PROVIDER_ID_PATTERN)).annotate({
          description:
            "Only list calls that made at least one attempt against this provider.",
        }),
      ),
    },
    success: CallListSchema,
    error: [callProblem(401), callProblem(422)],
  }),
  HttpApiEndpoint.get("get", "/v1/calls/:call_id", {
    params: {
      call_id: Schema.String.check(pattern(CALL_ID_PATTERN)),
    },
    query: {
      wait_s: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 60 })),
      ),
      include: Schema.optionalKey(
        Schema.Union([
          Schema.Literal("next_step"),
          Schema.Array(Schema.Literal("next_step")),
        ]),
      ),
    },
    success: CallResultSchema,
    error: [
      callProblem(401),
      NotFoundErrorSchema.pipe(HttpApiSchema.status(404)),
      callProblem(422),
    ],
  }),
);

const discoveryGroup = HttpApiGroup.make("discovery").add(
  HttpApiEndpoint.get("discover", "/v1/discover", {
    query: {
      topic: Schema.optionalKey(TopicSchema).annotate({
        description:
          "The topic whose capabilities and providers to list. Not with `provider`.",
      }),
      provider: Schema.optionalKey(
        Schema.String.check(pattern(PROVIDER_ID_PATTERN)),
      ).annotate({
        description:
          "The provider to describe, with its groups, or its operations when it does not group them.",
      }),
      group: Schema.optionalKey(
        Schema.String.check(Schema.isBetweenLength(1, 80)),
      ).annotate({
        description:
          "The group of the `provider` whose operations to list, which `provider` is needed for.",
      }),
      limit: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 200 })),
      ).annotate({
        description:
          "How many operations a page gives at most. A page holds fewer when more would not fit one answer.",
      }),
      cursor: Schema.optionalKey(
        Schema.String.check(Schema.isBetweenLength(1, 4096)),
      ).annotate({
        description: "The `next` of the page before.",
      }),
    },
    success: DiscoverResultSchema,
    error: [
      UnauthenticatedErrorSchema.pipe(HttpApiSchema.status(401)),
      NotFoundErrorSchema.pipe(HttpApiSchema.status(404)),
      ProblemDetailsJson.pipe(HttpApiSchema.status(422)),
    ],
  }),
  HttpApiEndpoint.get("inspect", "/v1/inspect", {
    query: {
      id: Schema.String.check(
        pattern(/^(?:[a-z0-9]+(?:\.[a-z0-9]+)+|[^\s/]+\/\S*)$/),
      ).annotate({
        description:
          "A capability (`people.email.find`) or an operation by its address (`api.hunter.io/v2/email-finder`, URL-encoded here as any query value), as `discover` gives them. An id with `/` is an operation, and one with a `.` and no `/` a capability.",
      }),
      method: Schema.optionalKey(HttpMethodSchema).annotate({
        description: "Filter an operation to one HTTP method (e.g. GET, POST).",
      }),
    },
    success: InspectResultSchema,
    error: [
      UnauthenticatedErrorSchema.pipe(HttpApiSchema.status(401)),
      NotFoundErrorSchema.pipe(HttpApiSchema.status(404)),
      ProblemDetailsJson.pipe(HttpApiSchema.status(422)),
    ],
  }),
);

const accountsGroup = HttpApiGroup.make("accounts").add(
  HttpApiEndpoint.get("list", "/v1/accounts", {
    query: {
      provider: Schema.optionalKey(
        Schema.String.check(pattern(PROVIDER_ID_PATTERN)),
      ).annotate({
        description: "Only list accounts connected to this provider.",
      }),
    },
    success: AccountListSchema,
    error: [
      UnauthenticatedErrorSchema.pipe(HttpApiSchema.status(401)),
      ProblemDetailsJson.pipe(HttpApiSchema.status(422)),
    ],
  }),
  HttpApiEndpoint.post("connect", "/v1/accounts/connect", {
    payload: AccountConnectRequestSchema,
    success: [
      AccountConnectResponseSchema,
      AccountConnectResponseSchema.pipe(HttpApiSchema.status(201)),
    ],
    error: [
      UnauthenticatedErrorSchema.pipe(HttpApiSchema.status(401)),
      NotFoundErrorSchema.pipe(HttpApiSchema.status(404)),
      ProblemDetailsJson.pipe(HttpApiSchema.status(422)),
    ],
  }),
);

export const DuangApi = HttpApi.make("duang")
  .add(callsGroup)
  .add(discoveryGroup)
  .add(accountsGroup)
  .annotate(OpenApi.Title, "duang")
  .annotate(OpenApi.Version, "0.1.0")
  .annotate(OpenApi.Servers, [{ url: "https://api.duang.ai" }])
  .annotate(OpenApi.Transform, (spec) => ({
    ...spec,
    components: {
      ...spec.components,
      securitySchemes: {
        ...spec.components?.securitySchemes,
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "Team API key (`duang_...`) or OAuth access token.",
        },
      },
    },
    security: [{ bearerAuth: [] }],
  }));
