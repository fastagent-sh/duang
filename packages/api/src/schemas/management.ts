import { Schema } from "effect";
import { CallResultSchema, makeCallSummarySchemas } from "./calls";
import {
  CapabilityStateSchema,
  HttpMethodSchema,
  JsonObjectSchema,
  ProviderKindSchema,
  ProviderStateSchema,
  pattern,
  SubjectSchema,
  TopicSchema,
} from "./shared";

const LogoDataUrlSchema = Schema.String.check(
  pattern(/^data:image\/(svg\+xml|png);base64,[A-Za-z0-9+/]+={0,2}$/),
  Schema.isMaxLength(16000),
);

export const RoleSchema = Schema.Literals(["owner", "member"]).annotate({
  identifier: "Role",
  description:
    "An owner manages the team's members and invitations; a member sees them.",
});
export type Role = typeof RoleSchema.Type;

export const NameBodySchema = Schema.Struct({
  name: Schema.NonEmptyString.annotate({
    description:
      "One line of text that is not blank, which is trimmed. A team's is at most 100 characters and a key's at most 32.",
  }),
}).annotate({ identifier: "NameBody" });
export type NameBody = typeof NameBodySchema.Type;

export const TeamSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.String,
  role: RoleSchema,
  created_at: Schema.NonEmptyString,
}).annotate({ identifier: "Team" });
export type Team = typeof TeamSchema.Type;

export const TeamListSchema = Schema.Struct({
  teams: Schema.Array(TeamSchema),
}).annotate({ identifier: "TeamList" });
export type TeamList = typeof TeamListSchema.Type;

export const KeyCreatorSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.NullOr(Schema.String),
}).annotate({ identifier: "KeyCreator" });
export type KeyCreator = typeof KeyCreatorSchema.Type;

const KeyFieldsObject = {
  id: Schema.NonEmptyString,
  name: Schema.NullOr(Schema.String),
  kind: Schema.Literals(["team", "device"]),
  start: Schema.NullOr(Schema.String),
  created_at: Schema.NonEmptyString,
  last_used_at: Schema.NullOr(Schema.String),
  created_by: Schema.NullOr(KeyCreatorSchema),
};

export const KeySchema = Schema.Struct(KeyFieldsObject).annotate({
  identifier: "Key",
});
export type TeamKey = typeof KeySchema.Type;

export const KeyListSchema = Schema.Struct({
  keys: Schema.Array(KeySchema),
}).annotate({ identifier: "KeyList" });
export type KeyList = typeof KeyListSchema.Type;

export const CreatedKeySchema = Schema.Struct({
  ...KeyFieldsObject,
  key: Schema.NonEmptyString,
}).annotate({ identifier: "CreatedKey" });
export type CreatedTeamKey = typeof CreatedKeySchema.Type;

export const GrantSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  client: Schema.Struct({
    id: Schema.NonEmptyString,
    name: Schema.String,
  }),
  person: Schema.Struct({
    id: Schema.NonEmptyString,
    name: Schema.String,
  }),
  approved_at: Schema.NonEmptyString,
}).annotate({ identifier: "Grant" });
export type TeamGrant = typeof GrantSchema.Type;

export const GrantListSchema = Schema.Struct({
  grants: Schema.Array(GrantSchema),
}).annotate({ identifier: "GrantList" });
export type GrantList = typeof GrantListSchema.Type;

export const AuthFieldOptionSchema = Schema.Struct({
  value: Schema.NonEmptyString,
  label: Schema.NonEmptyString,
}).annotate({ identifier: "AuthFieldOption" });
export type AuthFieldOption = typeof AuthFieldOptionSchema.Type;

export const AuthFieldSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  secret: Schema.Boolean,
  label: Schema.optionalKey(Schema.NonEmptyString),
  placeholder: Schema.optionalKey(Schema.String),
  options: Schema.optionalKey(
    Schema.Array(AuthFieldOptionSchema).check(Schema.isMinLength(1)),
  ),
}).annotate({ identifier: "AuthField" });
export type AuthField = typeof AuthFieldSchema.Type;

export const OAuthAppOwnershipSchema = Schema.Literals(["deployment", "team"]);

export const ConnectableProviderSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  kind: Schema.Literals(["api_key", "oauth"]),
  fields: Schema.Array(AuthFieldSchema),
  /** True when the provider supports OAuth approval (including dual-mode providers). */
  supports_oauth: Schema.optionalKey(Schema.Boolean),
  /** True when the provider accepts stored fields (API key or tokenExchange app credentials). */
  supports_api_key: Schema.optionalKey(Schema.Boolean),
  /** OAuth app metadata when the provider supports OAuth. */
  oauth_app: Schema.optionalKey(
    Schema.Struct({
      app: Schema.NonEmptyString,
      ownership: OAuthAppOwnershipSchema,
    }),
  ),
  topics: Schema.optionalKey(
    Schema.Array(TopicSchema).check(Schema.isMinLength(1), Schema.isUnique()),
  ),
  logo: Schema.optionalKey(LogoDataUrlSchema),
  key_source: Schema.optionalKey(
    Schema.Struct({
      url: Schema.NonEmptyString,
      steps: Schema.Array(Schema.String),
    }),
  ),
}).annotate({ identifier: "ConnectableProvider" });
export type ConnectableProvider = typeof ConnectableProviderSchema.Type;

export const ConnectableProviderListSchema = Schema.Struct({
  providers: Schema.Array(ConnectableProviderSchema),
}).annotate({ identifier: "ConnectableProviderList" });
export type ConnectableProviderList = typeof ConnectableProviderListSchema.Type;

export const ConnectionSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  provider: Schema.NonEmptyString,
  name: Schema.String,
  kind: Schema.Literals(["api_key", "oauth"]),
  account: Schema.NullOr(
    Schema.Struct({
      subject: Schema.String,
      label: Schema.String,
      avatar: Schema.optional(Schema.String),
    }),
  ),
  scopes: Schema.NullOr(Schema.Array(Schema.String)),
  state: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("active") }),
    Schema.Struct({
      kind: Schema.Literal("needs_authorization"),
      reason: Schema.Literals([
        "credential_refused",
        "authorization_revoked",
        "missing_scopes",
      ]),
    }),
  ]),
  is_default: Schema.Boolean,
  expires_at: Schema.NullOr(Schema.String),
  created_by: Schema.String,
  created_at: Schema.NonEmptyString,
}).annotate({ identifier: "Connection" });
export type Connection = typeof ConnectionSchema.Type;

export const ConnectionListSchema = Schema.Struct({
  connections: Schema.Array(ConnectionSchema),
}).annotate({ identifier: "ConnectionList" });
export type ConnectionList = typeof ConnectionListSchema.Type;

export const ConnectionChangeSchema = Schema.Union([
  Schema.Struct({
    name: Schema.String.check(Schema.isBetweenLength(1, 64)),
  }),
  Schema.Struct({
    default: Schema.Literal(true),
  }),
]).annotate({ identifier: "ConnectionChange" });
export type ConnectionChange = typeof ConnectionChangeSchema.Type;

export const ConnectionLinkBodySchema = Schema.Struct({
  provider: Schema.String.check(Schema.isBetweenLength(1, 64)),
  repairs: Schema.optionalKey(
    Schema.String.check(Schema.isBetweenLength(1, 64)),
  ),
}).annotate({ identifier: "ConnectionLinkBody" });
export type ConnectionLinkBody = typeof ConnectionLinkBodySchema.Type;

export const OpenedLinkSchema = Schema.Struct({
  url: Schema.NonEmptyString,
  provider: Schema.NonEmptyString,
  expires_at: Schema.NonEmptyString,
}).annotate({ identifier: "OpenedLink" });
export type OpenedLink = typeof OpenedLinkSchema.Type;

const TeamRefSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.String,
});

export const TeamOAuthAppBodySchema = Schema.Struct({
  client_id: Schema.NonEmptyString.check(Schema.isMaxLength(256)),
  client_secret: Schema.NonEmptyString.check(Schema.isMaxLength(8192)),
}).annotate({ identifier: "TeamOAuthAppBody" });
export type TeamOAuthAppBody = typeof TeamOAuthAppBodySchema.Type;

export const TeamOAuthAppSchema = Schema.Struct({
  app: Schema.NonEmptyString,
  configured: Schema.Boolean,
  client_id: Schema.NullOr(Schema.String),
  redirect_uri: Schema.NonEmptyString,
}).annotate({ identifier: "TeamOAuthApp" });
export type TeamOAuthApp = typeof TeamOAuthAppSchema.Type;

export const ConnectionLinkPageSchema = Schema.Struct({
  team: TeamRefSchema,
  provider: ConnectableProviderSchema,
  expires_at: Schema.NonEmptyString,
  repairs: Schema.NullOr(Schema.String),
  /**
   * What the call that sent a person here asked for, so that they can tell what their agent was
   * doing: a capability (`people.email.find`), or a method and an address without its query
   * (`GET https://app.asana.com/api/1.0/users/me`). Null when a member opened the link.
   */
  wanted: Schema.NullOr(Schema.String),
  shared_with_team: Schema.Literal(true),
  /** Populated when the provider supports a team-owned OAuth app (BYO OAuth). */
  oauth_app: Schema.optionalKey(TeamOAuthAppSchema),
}).annotate({ identifier: "ConnectionLinkPage" });
export type ConnectionLinkPage = typeof ConnectionLinkPageSchema.Type;

export const ApiKeyBodySchema = Schema.Struct({
  secret: Schema.Record(
    Schema.String,
    Schema.String.check(Schema.isMaxLength(8192)),
  ),
  name: Schema.optionalKey(Schema.String.check(Schema.isBetweenLength(1, 64))),
}).annotate({ identifier: "ApiKeyBody" });
export type ApiKeyBody = typeof ApiKeyBodySchema.Type;

export const MemberSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  role: RoleSchema,
  created_at: Schema.NonEmptyString,
  user: Schema.Struct({
    id: Schema.NonEmptyString,
    name: Schema.String,
    email: Schema.String,
    image: Schema.NullOr(Schema.String),
  }),
}).annotate({ identifier: "Member" });
export type Member = typeof MemberSchema.Type;

export const MemberListSchema = Schema.Struct({
  members: Schema.Array(MemberSchema),
}).annotate({ identifier: "MemberList" });
export type MemberList = typeof MemberListSchema.Type;

export const InvitationInviterSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.String,
  email: Schema.String,
}).annotate({ identifier: "InvitationInviter" });
export type InvitationInviter = typeof InvitationInviterSchema.Type;

export const InvitationSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  email: Schema.String,
  role: RoleSchema,
  status: Schema.String,
  inviter: InvitationInviterSchema,
  expires_at: Schema.NonEmptyString,
  created_at: Schema.NonEmptyString,
}).annotate({ identifier: "Invitation" });
export type Invitation = typeof InvitationSchema.Type;

export const CreatedInvitationSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  email: Schema.String,
  role: RoleSchema,
  status: Schema.String,
  inviter: InvitationInviterSchema,
  expires_at: Schema.NonEmptyString,
  created_at: Schema.NonEmptyString,
  mail_delivery: Schema.Literals(["sent", "disabled"]),
}).annotate({ identifier: "CreatedInvitation" });
export type CreatedInvitation = typeof CreatedInvitationSchema.Type;

export const InvitationListSchema = Schema.Struct({
  invitations: Schema.Array(InvitationSchema),
}).annotate({ identifier: "InvitationList" });
export type InvitationList = typeof InvitationListSchema.Type;

export const RoleBodySchema = Schema.Struct({
  role: RoleSchema,
}).annotate({ identifier: "RoleBody" });
export type RoleBody = typeof RoleBodySchema.Type;

export const InviteBodySchema = Schema.Struct({
  email: Schema.String.check(Schema.isMaxLength(254)),
  role: RoleSchema,
  resend: Schema.optionalKey(Schema.Boolean),
}).annotate({ identifier: "InviteBody" });
export type InviteBody = typeof InviteBodySchema.Type;

export const InvitationOfferSchema = Schema.Struct({
  team: TeamRefSchema,
  role: RoleSchema,
  inviter: InvitationInviterSchema,
  expires_at: Schema.NonEmptyString,
}).annotate({ identifier: "InvitationOffer" });
export type InvitationOffer = typeof InvitationOfferSchema.Type;

export const InvitationPreviewSchema = Schema.Struct({
  team: Schema.Struct({ name: Schema.String }),
  role: RoleSchema,
  expires_at: Schema.NonEmptyString,
}).annotate({ identifier: "InvitationPreview" });
export type InvitationPreview = typeof InvitationPreviewSchema.Type;

export const UserInvitationSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  team: TeamRefSchema,
  role: RoleSchema,
  inviter: InvitationInviterSchema,
  expires_at: Schema.NonEmptyString,
  created_at: Schema.NonEmptyString,
}).annotate({ identifier: "UserInvitation" });
export type UserInvitation = typeof UserInvitationSchema.Type;

export const UserInvitationListSchema = Schema.Struct({
  invitations: Schema.Array(UserInvitationSchema),
}).annotate({ identifier: "UserInvitationList" });
export type UserInvitationList = typeof UserInvitationListSchema.Type;

export const MailFailureSchema = Schema.Struct({
  error: Schema.Literal("mail_delivery_failed"),
  invitation: InvitationSchema,
}).annotate({ identifier: "MailFailure" });
export type MailFailure = typeof MailFailureSchema.Type;

export const CallCallerSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("key"),
    id: Schema.NonEmptyString,
    name: Schema.NullOr(Schema.String),
    revoked: Schema.Boolean,
  }),
  Schema.Struct({
    kind: Schema.Literal("grant"),
    id: Schema.NonEmptyString,
    client: Schema.String,
    person: Schema.NullOr(Schema.String),
    ended: Schema.Boolean,
  }),
]).annotate({ identifier: "CallCaller" });
export type CallCaller = typeof CallCallerSchema.Type;

export const CallDetailSchema = Schema.Struct({
  result: CallResultSchema,
  created_at: Schema.NonEmptyString,
  finished_at: Schema.optionalKey(Schema.NonEmptyString),
  caller: CallCallerSchema,
}).annotate({ identifier: "CallDetail" });
export type CallDetail = typeof CallDetailSchema.Type;

const managementSummaries = makeCallSummarySchemas({
  caller: CallCallerSchema,
});
export const ManagementCallSummarySchema = managementSummaries.CallSummary;
export type ManagementCallSummary = typeof ManagementCallSummarySchema.Type;
/** Six most recently used operations; totals include every call in the last seven days. */
export const TeamActivitySchema = Schema.Struct({
  total: Schema.Int,
  succeeded: Schema.Int,
  operations: Schema.Array(
    Schema.Struct({
      provider: Schema.NullOr(Schema.String),
      capability: Schema.NullOr(Schema.String),
      operation: Schema.String,
      name: Schema.NullOr(Schema.String),
      count: Schema.Int,
      failed: Schema.Int,
      charged_usd: Schema.String,
      last_at: Schema.String,
    }),
  ),
}).annotate({ identifier: "TeamActivity" });
export type TeamActivity = typeof TeamActivitySchema.Type;

export const ManagementCallListSchema = managementSummaries.CallList;
export type ManagementCallList = typeof ManagementCallListSchema.Type;

export const InjectionSchema = Schema.Union([
  Schema.Struct({
    in: Schema.Literals(["header", "query", "body"]),
    name: Schema.String.check(Schema.isBetweenLength(1, 128)),
    value: Schema.String.check(Schema.isBetweenLength(1, 512)),
  }),
  Schema.Struct({
    in: Schema.Literal("basic"),
    username: Schema.String.check(Schema.isBetweenLength(1, 512)),
    password: Schema.String.check(Schema.isBetweenLength(1, 512)),
  }),
]).annotate({ identifier: "Injection" });
export type Injection = typeof InjectionSchema.Type;

export const CustomOperationSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  method: Schema.NonEmptyString,
  path: Schema.String,
  effect: Schema.Literals(["read", "write"]),
  summary: Schema.String,
}).annotate({ identifier: "CustomOperation" });
export type CustomOperation = typeof CustomOperationSchema.Type;

export const CustomProviderBodySchema = Schema.Struct({
  name: Schema.String.check(Schema.isBetweenLength(1, 64)),
  base_url: Schema.String.check(Schema.isBetweenLength(1, 2048)),
  fields: Schema.optionalKey(
    Schema.Array(Schema.String.check(Schema.isBetweenLength(1, 32))).check(
      Schema.isMaxLength(8),
    ),
  ),
  inject: Schema.Array(InjectionSchema).check(Schema.isBetweenLength(1, 8)),
}).annotate({ identifier: "CustomProviderBody" });
export type CustomProviderBody = typeof CustomProviderBodySchema.Type;

const RegistrationFields = {
  base_url: Schema.NonEmptyString,
  fields: Schema.Array(Schema.String),
  inject: Schema.Array(InjectionSchema),
  created_by: KeyCreatorSchema,
  created_at: Schema.NonEmptyString,
  operations: Schema.Array(CustomOperationSchema),
  operations_imported_at: Schema.NullOr(Schema.String),
};

export const CustomProviderSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  ...RegistrationFields,
}).annotate({ identifier: "CustomProvider" });
export type CustomProvider = typeof CustomProviderSchema.Type;

export const ProviderRegistrationSchema = Schema.Struct(
  RegistrationFields,
).annotate({ identifier: "ProviderRegistration" });
export type ProviderRegistration = typeof ProviderRegistrationSchema.Type;

export const OpenedApprovalSchema = Schema.Struct({
  url: Schema.NonEmptyString,
}).annotate({ identifier: "OpenedApproval" });
export type OpenedApproval = typeof OpenedApprovalSchema.Type;

export const ApprovalAnswerSchema = Schema.Union([
  Schema.Struct({
    state: Schema.String.check(Schema.isBetweenLength(1, 128)),
    code: Schema.String.check(Schema.isBetweenLength(1, 4096)),
  }),
  Schema.Struct({
    state: Schema.String.check(Schema.isBetweenLength(1, 128)),
    error: Schema.String.check(Schema.isBetweenLength(1, 256)),
  }),
]).annotate({ identifier: "ApprovalAnswer" });
export type ApprovalAnswer = typeof ApprovalAnswerSchema.Type;

export const ConnectionApprovalSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("connected"),
    team: TeamRefSchema,
    provider: ConnectableProviderSchema,
    connection: ConnectionSchema,
  }),
  Schema.Struct({
    kind: Schema.Literal("denied"),
    team: TeamRefSchema,
    provider: ConnectableProviderSchema,
    link_url: Schema.NonEmptyString,
  }),
  Schema.Struct({
    kind: Schema.Literal("missing_scopes"),
    team: TeamRefSchema,
    provider: ConnectableProviderSchema,
    link_url: Schema.NonEmptyString,
    missing: Schema.Array(Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("different_account"),
    team: TeamRefSchema,
    provider: ConnectableProviderSchema,
    link_url: Schema.NonEmptyString,
    approved: Schema.String,
    expected: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("failed"),
    team: TeamRefSchema,
    provider: ConnectableProviderSchema,
    link_url: Schema.NonEmptyString,
  }),
]).annotate({ identifier: "ConnectionApproval" });
export type ConnectionApproval = typeof ConnectionApprovalSchema.Type;

export const OpenApiImportBodySchema = Schema.Struct({
  openapi: JsonObjectSchema,
  read: Schema.optionalKey(
    Schema.Array(Schema.String.check(Schema.isBetweenLength(1, 100))).check(
      Schema.isMaxLength(500),
    ),
  ),
}).annotate({ identifier: "OpenApiImportBody" });
export type OpenApiImportBody = typeof OpenApiImportBodySchema.Type;

export const OpenApiImportSchema = Schema.Struct({
  provider: CustomProviderSchema,
  skipped: Schema.Array(
    Schema.Struct({
      method: Schema.String,
      path: Schema.String,
      reason: Schema.String,
    }),
  ),
}).annotate({ identifier: "OpenApiImport" });
export type OpenApiImport = typeof OpenApiImportSchema.Type;

export const ProviderConnectionSchema = Schema.Union([
  Schema.Struct({ state: Schema.Literal("none") }),
  Schema.Struct({
    state: Schema.Literals(["active", "needs_authorization"]),
    id: Schema.NonEmptyString,
    name: Schema.String,
  }),
]).annotate({ identifier: "ProviderConnection" });
export type ProviderConnection = typeof ProviderConnectionSchema.Type;

export const TeamProviderSchema = Schema.Struct({
  name: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  summary: Schema.optionalKey(Schema.String),
  logo: Schema.optionalKey(LogoDataUrlSchema),
  topics: Schema.optionalKey(
    Schema.Array(TopicSchema).check(Schema.isMinLength(1), Schema.isUnique()),
  ),
  asks: Schema.optionalKey(Schema.Array(Schema.String)),
  kind: ProviderKindSchema,
  custom: Schema.Boolean,
  connection: ProviderConnectionSchema,
  state: ProviderStateSchema,
  registration: Schema.optionalKey(ProviderRegistrationSchema),
}).annotate({ identifier: "TeamProvider" });
export type TeamProvider = typeof TeamProviderSchema.Type;

export const ProviderListSchema = Schema.Struct({
  providers: Schema.Array(TeamProviderSchema),
}).annotate({ identifier: "ProviderList" });
export type ProviderList = typeof ProviderListSchema.Type;

export const ProviderOperationSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  summary: Schema.String,
  group: Schema.optionalKey(Schema.String),
  effect: Schema.Literals(["read", "write"]),
  name: Schema.NonEmptyString,
  method: HttpMethodSchema,
}).annotate({ identifier: "ProviderOperation" });
export type ProviderOperation = typeof ProviderOperationSchema.Type;

export const OperationInputSchema = Schema.Struct({
  path: Schema.optionalKey(JsonObjectSchema),
  query: Schema.optionalKey(JsonObjectSchema),
  headers: Schema.optionalKey(JsonObjectSchema),
  body: Schema.optionalKey(Schema.Unknown),
}).annotate({ identifier: "OperationInput" });
export type OperationInput = typeof OperationInputSchema.Type;

export const ManagementProviderDetailSchema = Schema.Struct({
  provider: TeamProviderSchema,
  operations: Schema.Array(ProviderOperationSchema),
  ask: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        say: Schema.String,
        operation: Schema.String,
        sample: Schema.optionalKey(
          Schema.Struct({
            recorded_at: Schema.optionalKey(Schema.String),
            input: OperationInputSchema,
            body: Schema.Unknown,
          }),
        ),
        reply: Schema.optionalKey(Schema.String),
      }),
    ),
  ),
  limits: Schema.optionalKey(Schema.Array(Schema.String)),
}).annotate({ identifier: "ProviderDetail" });
export type ManagementProviderDetail =
  typeof ManagementProviderDetailSchema.Type;

export const ManagementOperationDetailSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  summary: Schema.String,
  description: Schema.String,
  notes: Schema.optionalKey(Schema.Array(Schema.String)),
  group: Schema.optionalKey(Schema.String),
  effect: Schema.Literals(["read", "write"]),
  input_schema: JsonObjectSchema,
  output_schema: Schema.optionalKey(JsonObjectSchema),
  examples: Schema.Array(Schema.Struct({ input: OperationInputSchema })),
  paginated: Schema.Boolean,
  method: HttpMethodSchema,
}).annotate({ identifier: "OperationDetail" });
export type ManagementOperationDetail =
  typeof ManagementOperationDetailSchema.Type;

export const CapabilityServingSchema = Schema.Struct({
  provider: Schema.NonEmptyString,
  operation: Schema.NonEmptyString,
  summary: Schema.String,
  state: ProviderStateSchema,
}).annotate({ identifier: "CapabilityServing" });
export type CapabilityServing = typeof CapabilityServingSchema.Type;

const CapabilitySummaryFields = {
  name: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  summary: Schema.String,
  topics: Schema.Array(TopicSchema).check(
    Schema.isMinLength(1),
    Schema.isUnique(),
  ),
  subject: SubjectSchema,
  state: CapabilityStateSchema,
  serving: Schema.Array(CapabilityServingSchema),
};

export const CapabilitySummarySchema = Schema.Struct(
  CapabilitySummaryFields,
).annotate({ identifier: "CapabilitySummary" });
export type CapabilitySummary = typeof CapabilitySummarySchema.Type;

export const CapabilityListSchema = Schema.Struct({
  capabilities: Schema.Array(CapabilitySummarySchema),
}).annotate({ identifier: "CapabilityList" });
export type CapabilityList = typeof CapabilityListSchema.Type;

export const ManagementCapabilityDetailSchema = Schema.Struct({
  ...CapabilitySummaryFields,
  description: Schema.String,
  notes: Schema.optionalKey(Schema.Array(Schema.String)),
  input_schema: JsonObjectSchema,
  output_schema: JsonObjectSchema,
  examples: Schema.Array(Schema.Struct({ input: JsonObjectSchema })),
}).annotate({ identifier: "CapabilityDetail" });
export type ManagementCapabilityDetail =
  typeof ManagementCapabilityDetailSchema.Type;
