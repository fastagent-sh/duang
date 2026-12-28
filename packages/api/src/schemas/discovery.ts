import { PROVIDER_ID_PATTERN } from "@duang-ai/engine/ids";
import { Schema } from "effect";
import {
  CapabilityStateSchema,
  HttpMethodSchema,
  JsonObjectSchema,
  PageRequestSchema,
  ProviderKindSchema,
  ProviderStateSchema,
  pattern,
  TopicSchema,
  UsdSchema,
} from "./shared";

const HttpsUrlSchema = Schema.String.check(pattern(/^https:\/\//));

export const HealthSchema = Schema.Struct({
  state: Schema.Literals(["healthy", "degraded", "outage"]),
}).annotate({
  identifier: "Health",
  description:
    "How the provider has answered this deployment's calls in the last hour. `healthy` unless it has failed to answer them; `degraded` when it failed a good share of the latest; `outage` when it failed the latest few in a row. Only a provider's own failures count (no answer, an error of its own, its limits on the deployment's account), never a refused input or a team's own account; little or no traffic is `healthy`.",
});
export type Health = typeof HealthSchema.Type;

export const PriceSchema = Schema.Union([
  Schema.Null,
  Schema.Struct({
    // Optional to a client, which a server older than it does not send it to.
    charged_by: Schema.optionalKey(Schema.Literals(["call", "use"])),
    examples: Schema.Array(
      Schema.Struct({
        example: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
        usd: UsdSchema,
      }),
    ),
  }),
]).annotate({
  identifier: "Price",
  description:
    "What a call to it costs the team here. `null`: nothing is charged here; `access` says why. Otherwise, for each of the `examples` given beside it (by its place among them), what a call made with it holds before it is sent: `0` for one that is free. `charged_by` `call`: that is what a call the provider bills is charged. `use`: a call is charged what it used, by the provider's own measure (such as the tokens of what it returned, or the results it found), at most what it held: for a page read by its tokens, held for a very long one, often far less.",
});

export const AccessSchema = Schema.Literals([
  "free",
  "deployment_account",
  "team_account",
  "choose_account",
  "connect_first",
  "reconnect_first",
]).annotate({
  identifier: "Access",
  description:
    "Whose account a call to it is made with, and whether it can be made now. `free`: no account, nothing charged. `deployment_account`: this deployment's own, and `price` is what the team is charged. `team_account`: the team's connected account, which the provider bills; nothing is charged here. `choose_account`: the team has connected several and none is the default: a call names one in `account`. `connect_first`: the team has none; a call answers with a link for a person to connect one. `reconnect_first`: the team's account stopped working; a call answers with a link for a person to connect it again.",
});
export type Access = typeof AccessSchema.Type;
export type Price = typeof PriceSchema.Type;

export const TeamAccountSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  provider: Schema.NonEmptyString,
  state: Schema.Literals(["active", "needs_authorization"]),
  default: Schema.Boolean,
}).annotate({
  identifier: "TeamAccount",
  description:
    "An external account the team connected to a provider. A request call names one by its `id` in `account`.",
});
export type TeamAccount = typeof TeamAccountSchema.Type;

export const AccountListSchema = Schema.Struct({
  accounts: Schema.Array(TeamAccountSchema),
}).annotate({
  identifier: "AccountList",
  description:
    "Accounts the team has connected to external providers, oldest first within each provider.",
});
export type AccountList = typeof AccountListSchema.Type;

const ProviderSummaryRefSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
});

export const MapOperationSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  method: HttpMethodSchema,
  effect: Schema.Literals(["read", "write"]),
  summary: Schema.String,
}).annotate({
  identifier: "MapOperation",
  description:
    "An operation, by its address and method. `inspect` gives what it takes and gives, its price and any connected accounts.",
});
export type MapOperation = typeof MapOperationSchema.Type;

export const MapGroupSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  operation_count: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  ),
  operations: Schema.optionalKey(Schema.Array(MapOperationSchema)),
}).annotate({
  identifier: "MapGroup",
  description:
    "A group of a provider's operations: what part of the provider they act on. It has `operations` or `operation_count`.",
});
export type MapGroup = typeof MapGroupSchema.Type;

export const MapProviderSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  summary: Schema.optionalKey(Schema.String),
  kind: ProviderKindSchema,
  state: ProviderStateSchema,
  account_count: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  ),
  group_count: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  ),
  groups: Schema.optionalKey(Schema.Array(MapGroupSchema)),
  operation_count: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  ),
  operations: Schema.optionalKey(Schema.Array(MapOperationSchema)),
}).annotate({
  identifier: "MapProvider",
  description:
    "A provider. `account_count` is present when the team has connected one or more accounts to it. It has one of `groups`, `group_count`, `operations` and `operation_count`: `discover` with `provider` lists what it has.",
});
export type MapProvider = typeof MapProviderSchema.Type;

export const MapCapabilitySchema = Schema.Struct({
  id: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  summary: Schema.String,
  state: CapabilityStateSchema,
  providers: Schema.Array(Schema.NonEmptyString),
}).annotate({
  identifier: "MapCapability",
  description:
    "A capability, which a call names with its input: `inspect` gives what it takes and gives.",
});
export type MapCapability = typeof MapCapabilitySchema.Type;

export const BriefCapabilitySchema = Schema.Struct({
  id: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  state: CapabilityStateSchema,
}).annotate({
  identifier: "BriefCapability",
  description:
    "A capability, by what it does: `discover` with its topic gives its summary and providers, and `inspect` what it takes and gives.",
});
export type BriefCapability = typeof BriefCapabilitySchema.Type;

export const BriefProviderSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  kind: ProviderKindSchema,
  state: ProviderStateSchema,
}).annotate({
  identifier: "BriefProvider",
  description:
    "A provider, by what it is called: `discover` with its topic gives its summary, and with `provider` what it has.",
});
export type BriefProvider = typeof BriefProviderSchema.Type;

/** What a topic is, which every answer that names one gives with it. */
const TopicWordsFields = {
  title: Schema.NonEmptyString.annotate({
    description: "What the topic is called.",
  }),
  summary: Schema.NonEmptyString.annotate({
    description: "What is under it, in a sentence.",
  }),
};

export const MapTopicSchema = Schema.Struct({
  topic: TopicSchema,
  ...TopicWordsFields,
  capabilities: Schema.optionalKey(Schema.Array(BriefCapabilitySchema)),
  providers: Schema.optionalKey(Schema.Array(BriefProviderSchema)),
  capability_count: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  ),
  provider_count: Schema.optionalKey(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  ),
}).annotate({
  identifier: "MapTopic",
  description:
    "A topic, with its `capabilities` and `providers` by name, or, when all of them would not fit one answer, with `capability_count` and `provider_count`: `discover` with `topic` lists them.",
});
export type MapTopic = typeof MapTopicSchema.Type;

export const DiscoverMapSchema = Schema.Struct({
  team: Schema.optionalKey(
    Schema.Struct({
      id: Schema.NonEmptyString,
      name: Schema.String,
      balance_usd: Schema.optionalKey(UsdSchema),
    }).annotate({
      description:
        "The team that asks: which one a person acting for it is acting for, and its balance where the deployment keeps one.",
    }),
  ),
  topics: Schema.Array(MapTopicSchema),
  custom_providers: Schema.optionalKey(Schema.Array(MapProviderSchema)),
}).annotate({
  identifier: "DiscoverMap",
  description:
    "The catalog, by topic: what `discover` gives with nothing asked. `custom_providers` are the team's own, which are under no topic.",
});
export type DiscoverMap = typeof DiscoverMapSchema.Type;

export const DiscoverTopicSchema = Schema.Struct({
  topic: TopicSchema,
  ...TopicWordsFields,
  capabilities: Schema.Array(MapCapabilitySchema),
  providers: Schema.Array(MapProviderSchema),
}).annotate({
  identifier: "DiscoverTopic",
  description: "What is under a topic: its capabilities and providers.",
});
export type DiscoverTopic = typeof DiscoverTopicSchema.Type;

export const PublicProviderDetailSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  summary: Schema.optionalKey(Schema.String),
  topics: Schema.optionalKey(
    Schema.Array(TopicSchema).check(Schema.isMinLength(1), Schema.isUnique()),
  ),
  kind: ProviderKindSchema,
  state: ProviderStateSchema,
  homepage: Schema.optionalKey(HttpsUrlSchema),
  documentation: Schema.optionalKey(HttpsUrlSchema),
  hosts: Schema.Array(HttpsUrlSchema),
  health: HealthSchema,
  accounts: Schema.Array(TeamAccountSchema),
  key_source: Schema.optionalKey(
    Schema.Struct({
      url: HttpsUrlSchema,
      steps: Schema.Array(Schema.String),
    }),
  ),
  limits: Schema.optionalKey(Schema.Array(Schema.String)),
}).annotate({
  identifier: "ProviderDetail",
  description:
    "What a provider is: where its calls go, the team's connected accounts for it, and where a person gets its key.",
});
export type PublicProviderDetail = typeof PublicProviderDetailSchema.Type;

export const DiscoverProviderSchema = Schema.Struct({
  provider: PublicProviderDetailSchema,
  groups: Schema.optionalKey(Schema.Array(MapGroupSchema)),
  operations: Schema.optionalKey(Schema.Array(MapOperationSchema)),
  next: Schema.optionalKey(Schema.NullOr(Schema.String)),
}).annotate({
  identifier: "DiscoverProvider",
  description:
    "A provider, with its groups, or its operations when it does not group them, a page at a time.",
});
export type DiscoverProvider = typeof DiscoverProviderSchema.Type;

export const DiscoverGroupSchema = Schema.Struct({
  provider: ProviderSummaryRefSchema,
  group: Schema.NonEmptyString,
  operations: Schema.Array(MapOperationSchema),
  next: Schema.NullOr(Schema.String),
}).annotate({
  identifier: "DiscoverGroup",
  description: "A group of a provider's operations, a page at a time.",
});
export type DiscoverGroup = typeof DiscoverGroupSchema.Type;

export const DiscoverResultSchema = Schema.Union([
  DiscoverMapSchema,
  DiscoverTopicSchema,
  DiscoverProviderSchema,
  DiscoverGroupSchema,
]).annotate({ identifier: "DiscoverResult" });
export type DiscoverResult = typeof DiscoverResultSchema.Type;

export const OperationMethodSchema = Schema.Struct({
  method: HttpMethodSchema,
  effect: Schema.Literals(["read", "write"]),
  summary: Schema.String,
  description: Schema.String,
  notes: Schema.optionalKey(Schema.Array(Schema.String)),
  group: Schema.optionalKey(Schema.String),
  capability: Schema.optionalKey(Schema.String),
  input_schema: JsonObjectSchema,
  output_schema: Schema.optionalKey(JsonObjectSchema),
  examples: Schema.Array(Schema.Struct({ request: PageRequestSchema })),
  paginated: Schema.Boolean,
  execution: Schema.optionalKey(Schema.Literals(["sync", "async"])).annotate({
    description:
      "Whether calls finish in a single round-trip (`sync`) or submit a background task that may return `pending` for polling with `get_call` (`async`).",
  }),
  access: Schema.optionalKey(AccessSchema),
  price: PriceSchema,
  health: HealthSchema,
}).annotate({
  identifier: "OperationMethod",
  description: "One method at an operation's address: an operation of its own.",
});
export type OperationMethod = typeof OperationMethodSchema.Type;

export const PublicOperationDetailSchema = Schema.Struct({
  object: Schema.Literal("operation"),
  id: Schema.NonEmptyString,
  provider: ProviderSummaryRefSchema,
  methods: Schema.Array(OperationMethodSchema),
  accounts: Schema.Array(TeamAccountSchema),
}).annotate({ identifier: "OperationDetail" });
export type PublicOperationDetail = typeof PublicOperationDetailSchema.Type;

export const ServingOperationSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  method: HttpMethodSchema,
  provider: ProviderSummaryRefSchema,
  paginated: Schema.optionalKey(Schema.Boolean).annotate({
    description:
      "Whether this provider's operation supports cursor pagination (`next_cursor` / `cursor`).",
  }),
  execution: Schema.optionalKey(Schema.Literals(["sync", "async"])).annotate({
    description:
      "Whether this provider's operation finishes synchronously (`sync`) or submits an asynchronous task (`async`).",
  }),
  access: Schema.optionalKey(AccessSchema),
  price: PriceSchema,
  health: HealthSchema,
}).annotate({
  identifier: "ServingOperation",
  description: "An operation that serves a capability.",
});
export type ServingOperation = typeof ServingOperationSchema.Type;

export const PublicCapabilityDetailSchema = Schema.Struct({
  object: Schema.Literal("capability"),
  id: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  summary: Schema.String,
  description: Schema.String,
  notes: Schema.optionalKey(Schema.Array(Schema.String)),
  topics: Schema.Array(TopicSchema).check(
    Schema.isMinLength(1),
    Schema.isUnique(),
  ),
  input_schema: JsonObjectSchema,
  output_schema: JsonObjectSchema,
  examples: Schema.Array(Schema.Struct({ input: JsonObjectSchema })),
  operations: Schema.Array(ServingOperationSchema),
}).annotate({ identifier: "CapabilityDetail" });
export type PublicCapabilityDetail = typeof PublicCapabilityDetailSchema.Type;

export const InspectResultSchema = Schema.Union([
  PublicCapabilityDetailSchema,
  PublicOperationDetailSchema,
]).annotate({ identifier: "InspectResult" });
export type InspectResult = typeof InspectResultSchema.Type;

const ConnectActionUrlSchema = Schema.String.check(
  pattern(
    /^(?:https:\/\/|http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$))/,
  ),
);

export const AccountConnectRequestSchema = Schema.Struct({
  provider: Schema.String.check(pattern(PROVIDER_ID_PATTERN)).annotate({
    description:
      "Provider to connect a team account for (e.g. github, linear).",
  }),
  repairs: Schema.optionalKey(Schema.NonEmptyString).annotate({
    description:
      "Optional existing connection id to re-authorize instead of adding a new account.",
  }),
}).annotate({ identifier: "AccountConnectRequest" });
export type AccountConnectRequest = typeof AccountConnectRequestSchema.Type;

export const AccountConnectResponseSchema = Schema.Struct({
  url: ConnectActionUrlSchema.annotate({
    description:
      "One-time console link where a team member signs in and connects the provider account.",
  }),
  provider: Schema.NonEmptyString,
  expires_at: Schema.NonEmptyString,
}).annotate({ identifier: "AccountConnectResponse" });
export type AccountConnectResponse = typeof AccountConnectResponseSchema.Type;
