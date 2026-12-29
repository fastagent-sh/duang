import { Schema } from "effect";
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";
import {
  ApiKeyBodySchema,
  ApprovalAnswerSchema,
  CallDetailSchema,
  CapabilityListSchema,
  ConnectableProviderListSchema,
  ConnectionApprovalSchema,
  ConnectionChangeSchema,
  ConnectionLinkBodySchema,
  ConnectionLinkPageSchema,
  ConnectionListSchema,
  ConnectionSchema,
  CreatedInvitationSchema,
  CreatedKeySchema,
  CustomProviderBodySchema,
  CustomProviderSchema,
  GrantListSchema,
  InvitationListSchema,
  InvitationOfferSchema,
  InvitationPreviewSchema,
  InviteBodySchema,
  KeyListSchema,
  KeySchema,
  MailFailureSchema,
  ManagementCallListSchema,
  ManagementCapabilityDetailSchema,
  ManagementOperationDetailSchema,
  ManagementProviderDetailSchema,
  MemberListSchema,
  MemberSchema,
  NameBodySchema,
  OpenApiImportBodySchema,
  OpenApiImportSchema,
  OpenedApprovalSchema,
  OpenedLinkSchema,
  ProviderListSchema,
  RoleBodySchema,
  TeamActivitySchema,
  TeamListSchema,
  TeamOAuthAppBodySchema,
  TeamOAuthAppSchema,
  TeamSchema,
  UserInvitationListSchema,
} from "./schemas/management";
import { RefusalSchema } from "./schemas/shared";

const refusal = (code: number) =>
  RefusalSchema.pipe(HttpApiSchema.status(code));

const teamsGroup = HttpApiGroup.make("teams").add(
  HttpApiEndpoint.get("list", "/v1/teams", {
    success: TeamListSchema,
    error: [refusal(401)],
  }),
  HttpApiEndpoint.post("create", "/v1/teams", {
    payload: NameBodySchema,
    success: TeamSchema.pipe(HttpApiSchema.status(201)),
    error: [refusal(400), refusal(401), refusal(403), refusal(413)],
  }),
  HttpApiEndpoint.get("listKeys", "/v1/teams/:team_id/keys", {
    params: { team_id: Schema.NonEmptyString },
    success: KeyListSchema,
    error: [refusal(401), refusal(404)],
  }),
  HttpApiEndpoint.post("createKey", "/v1/teams/:team_id/keys", {
    params: { team_id: Schema.NonEmptyString },
    payload: NameBodySchema,
    success: CreatedKeySchema.pipe(HttpApiSchema.status(201)),
    error: [
      refusal(400),
      refusal(401),
      refusal(403),
      refusal(404),
      refusal(413),
    ],
  }),
  HttpApiEndpoint.patch("renameKey", "/v1/teams/:team_id/keys/:key_id", {
    params: { team_id: Schema.NonEmptyString, key_id: Schema.NonEmptyString },
    payload: NameBodySchema,
    success: KeySchema,
    error: [
      refusal(400),
      refusal(401),
      refusal(403),
      refusal(404),
      refusal(413),
    ],
  }),
  HttpApiEndpoint.delete("deleteKey", "/v1/teams/:team_id/keys/:key_id", {
    params: { team_id: Schema.NonEmptyString, key_id: Schema.NonEmptyString },
    success: HttpApiSchema.NoContent,
    error: [refusal(401), refusal(403), refusal(404)],
  }),
  HttpApiEndpoint.get("listGrants", "/v1/teams/:team_id/grants", {
    params: { team_id: Schema.NonEmptyString },
    success: GrantListSchema,
    error: [refusal(401), refusal(404)],
  }),
  HttpApiEndpoint.delete("deleteGrant", "/v1/teams/:team_id/grants/:grant_id", {
    params: {
      team_id: Schema.NonEmptyString,
      grant_id: Schema.NonEmptyString,
    },
    success: HttpApiSchema.NoContent,
    error: [refusal(401), refusal(403), refusal(404)],
  }),
);

const teamCallsGroup = HttpApiGroup.make("calls").add(
  HttpApiEndpoint.get("activity", "/v1/teams/:team_id/activity", {
    params: { team_id: Schema.NonEmptyString },
    success: TeamActivitySchema,
    error: [refusal(401), refusal(404)],
  }),
  HttpApiEndpoint.get("list", "/v1/teams/:team_id/calls", {
    params: { team_id: Schema.NonEmptyString },
    query: {
      limit: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
      ),
      cursor: Schema.optionalKey(
        Schema.String.check(Schema.isBetweenLength(1, 4096)),
      ),
    },
    success: ManagementCallListSchema,
    error: [refusal(400), refusal(401), refusal(404)],
  }),
  HttpApiEndpoint.get("get", "/v1/teams/:team_id/calls/:call_id", {
    params: { team_id: Schema.NonEmptyString, call_id: Schema.NonEmptyString },
    success: CallDetailSchema,
    error: [refusal(401), refusal(404)],
  }),
);

const connectionsGroup = HttpApiGroup.make("connections").add(
  HttpApiEndpoint.get(
    "listConnectableProviders",
    "/v1/teams/:team_id/connectable-providers",
    {
      params: { team_id: Schema.NonEmptyString },
      success: ConnectableProviderListSchema,
      error: [refusal(401), refusal(404)],
    },
  ),
  HttpApiEndpoint.get("list", "/v1/teams/:team_id/connections", {
    params: { team_id: Schema.NonEmptyString },
    success: ConnectionListSchema,
    error: [refusal(401), refusal(404)],
  }),
  HttpApiEndpoint.patch(
    "update",
    "/v1/teams/:team_id/connections/:connection_id",
    {
      params: {
        team_id: Schema.NonEmptyString,
        connection_id: Schema.NonEmptyString,
      },
      payload: ConnectionChangeSchema,
      success: ConnectionSchema,
      error: [
        refusal(400),
        refusal(401),
        refusal(403),
        refusal(404),
        refusal(413),
      ],
    },
  ),
  HttpApiEndpoint.delete(
    "delete",
    "/v1/teams/:team_id/connections/:connection_id",
    {
      params: {
        team_id: Schema.NonEmptyString,
        connection_id: Schema.NonEmptyString,
      },
      success: HttpApiSchema.NoContent,
      error: [refusal(401), refusal(403), refusal(404)],
    },
  ),
  HttpApiEndpoint.post("openLink", "/v1/teams/:team_id/connection-links", {
    params: { team_id: Schema.NonEmptyString },
    payload: ConnectionLinkBodySchema,
    success: [
      OpenedLinkSchema,
      OpenedLinkSchema.pipe(HttpApiSchema.status(201)),
    ],
    error: [
      refusal(400),
      refusal(401),
      refusal(403),
      refusal(404),
      refusal(413),
    ],
  }),
  HttpApiEndpoint.get("getLink", "/v1/connection-links/:token", {
    params: { token: Schema.NonEmptyString },
    success: ConnectionLinkPageSchema,
    error: [refusal(401), refusal(404), refusal(410)],
  }),
  HttpApiEndpoint.post("pasteApiKey", "/v1/connection-links/:token/api-key", {
    params: { token: Schema.NonEmptyString },
    payload: ApiKeyBodySchema,
    success: ConnectionSchema.pipe(HttpApiSchema.status(201)),
    error: [
      refusal(400),
      refusal(401),
      refusal(403),
      refusal(404),
      refusal(410),
      refusal(413),
    ],
  }),
  HttpApiEndpoint.post("openApproval", "/v1/connection-links/:token/approval", {
    params: { token: Schema.NonEmptyString },
    success: OpenedApprovalSchema.pipe(HttpApiSchema.status(201)),
    error: [
      refusal(400),
      refusal(401),
      refusal(403),
      refusal(404),
      refusal(410),
    ],
  }),
  HttpApiEndpoint.post("completeApproval", "/v1/connection-approvals", {
    payload: ApprovalAnswerSchema,
    success: ConnectionApprovalSchema,
    error: [
      refusal(400),
      refusal(401),
      refusal(403),
      refusal(404),
      refusal(410),
      refusal(413),
    ],
  }),
  HttpApiEndpoint.get("getTeamOAuthApp", "/v1/teams/:team_id/oauth-apps/:app", {
    params: {
      team_id: Schema.NonEmptyString,
      app: Schema.NonEmptyString,
    },
    success: TeamOAuthAppSchema,
    error: [refusal(400), refusal(401), refusal(404)],
  }),
  HttpApiEndpoint.put("setTeamOAuthApp", "/v1/teams/:team_id/oauth-apps/:app", {
    params: {
      team_id: Schema.NonEmptyString,
      app: Schema.NonEmptyString,
    },
    payload: TeamOAuthAppBodySchema,
    success: TeamOAuthAppSchema,
    error: [
      refusal(400),
      refusal(401),
      refusal(403),
      refusal(404),
      refusal(413),
    ],
  }),
  HttpApiEndpoint.delete(
    "deleteTeamOAuthApp",
    "/v1/teams/:team_id/oauth-apps/:app",
    {
      params: {
        team_id: Schema.NonEmptyString,
        app: Schema.NonEmptyString,
      },
      success: HttpApiSchema.NoContent,
      error: [refusal(400), refusal(401), refusal(403), refusal(404)],
    },
  ),
);

const membersGroup = HttpApiGroup.make("members").add(
  HttpApiEndpoint.get("list", "/v1/teams/:team_id/members", {
    params: { team_id: Schema.NonEmptyString },
    success: MemberListSchema,
    error: [refusal(401), refusal(404)],
  }),
  HttpApiEndpoint.patch("updateRole", "/v1/teams/:team_id/members/:member_id", {
    params: {
      team_id: Schema.NonEmptyString,
      member_id: Schema.NonEmptyString,
    },
    payload: RoleBodySchema,
    success: MemberSchema,
    error: [
      refusal(400),
      refusal(401),
      refusal(403),
      refusal(404),
      refusal(409),
      refusal(413),
    ],
  }),
  HttpApiEndpoint.delete("remove", "/v1/teams/:team_id/members/:member_id", {
    params: {
      team_id: Schema.NonEmptyString,
      member_id: Schema.NonEmptyString,
    },
    success: HttpApiSchema.NoContent,
    error: [refusal(401), refusal(403), refusal(404), refusal(409)],
  }),
  HttpApiEndpoint.get("listInvitations", "/v1/teams/:team_id/invitations", {
    params: { team_id: Schema.NonEmptyString },
    success: InvitationListSchema,
    error: [refusal(401), refusal(403), refusal(404)],
  }),
  HttpApiEndpoint.post("invite", "/v1/teams/:team_id/invitations", {
    params: { team_id: Schema.NonEmptyString },
    payload: InviteBodySchema,
    success: [
      CreatedInvitationSchema,
      CreatedInvitationSchema.pipe(HttpApiSchema.status(201)),
    ],
    error: [
      refusal(400),
      refusal(401),
      refusal(403),
      refusal(404),
      refusal(409),
      refusal(413),
      MailFailureSchema.pipe(HttpApiSchema.status(503)),
    ],
  }),
  HttpApiEndpoint.delete(
    "cancelInvitation",
    "/v1/teams/:team_id/invitations/:invitation_id",
    {
      params: {
        team_id: Schema.NonEmptyString,
        invitation_id: Schema.NonEmptyString,
      },
      success: HttpApiSchema.NoContent,
      error: [refusal(401), refusal(403), refusal(404)],
    },
  ),
  HttpApiEndpoint.get("listMyInvitations", "/v1/invitations", {
    success: UserInvitationListSchema,
    error: [refusal(401)],
  }),
  HttpApiEndpoint.get(
    "previewInvitation",
    "/v1/invitations/:invitation_id/preview",
    {
      params: { invitation_id: Schema.NonEmptyString },
      success: InvitationPreviewSchema,
      error: [refusal(404), refusal(429)],
    },
  ),
  HttpApiEndpoint.get("getInvitation", "/v1/invitations/:invitation_id", {
    params: { invitation_id: Schema.NonEmptyString },
    success: InvitationOfferSchema,
    error: [refusal(401), refusal(403), refusal(404)],
  }),
  HttpApiEndpoint.post(
    "acceptInvitation",
    "/v1/invitations/:invitation_id/accept",
    {
      params: { invitation_id: Schema.NonEmptyString },
      success: TeamSchema,
      error: [refusal(401), refusal(403), refusal(404)],
    },
  ),
  HttpApiEndpoint.post(
    "rejectInvitation",
    "/v1/invitations/:invitation_id/reject",
    {
      params: { invitation_id: Schema.NonEmptyString },
      success: HttpApiSchema.NoContent,
      error: [refusal(401), refusal(403), refusal(404)],
    },
  ),
);

const catalogGroup = HttpApiGroup.make("catalog").add(
  HttpApiEndpoint.get("listProviders", "/v1/teams/:team_id/providers", {
    params: { team_id: Schema.NonEmptyString },
    query: {
      custom: Schema.optionalKey(Schema.Literals(["true", "false"])),
    },
    success: ProviderListSchema,
    error: [refusal(401), refusal(404)],
  }),
  HttpApiEndpoint.post("registerProvider", "/v1/teams/:team_id/providers", {
    params: { team_id: Schema.NonEmptyString },
    payload: CustomProviderBodySchema,
    success: CustomProviderSchema.pipe(HttpApiSchema.status(201)),
    error: [
      refusal(400),
      refusal(401),
      refusal(403),
      refusal(404),
      refusal(409),
      refusal(413),
      refusal(422),
    ],
  }),
  HttpApiEndpoint.get("getProvider", "/v1/teams/:team_id/providers/:name", {
    params: { team_id: Schema.NonEmptyString, name: Schema.NonEmptyString },
    success: ManagementProviderDetailSchema,
    error: [refusal(401), refusal(404)],
  }),
  HttpApiEndpoint.delete(
    "deleteProvider",
    "/v1/teams/:team_id/providers/:name",
    {
      params: { team_id: Schema.NonEmptyString, name: Schema.NonEmptyString },
      success: HttpApiSchema.NoContent,
      error: [refusal(401), refusal(403), refusal(404), refusal(409)],
    },
  ),
  HttpApiEndpoint.put(
    "importOperations",
    "/v1/teams/:team_id/providers/:name/operations",
    {
      params: { team_id: Schema.NonEmptyString, name: Schema.NonEmptyString },
      payload: OpenApiImportBodySchema,
      success: OpenApiImportSchema,
      error: [
        refusal(400),
        refusal(401),
        refusal(403),
        refusal(404),
        refusal(413),
      ],
    },
  ),
  HttpApiEndpoint.delete(
    "clearOperations",
    "/v1/teams/:team_id/providers/:name/operations",
    {
      params: { team_id: Schema.NonEmptyString, name: Schema.NonEmptyString },
      success: HttpApiSchema.NoContent,
      error: [refusal(401), refusal(403), refusal(404)],
    },
  ),
  HttpApiEndpoint.get(
    "getOperation",
    "/v1/teams/:team_id/providers/:name/operations/:operation",
    {
      params: {
        team_id: Schema.NonEmptyString,
        name: Schema.NonEmptyString,
        operation: Schema.NonEmptyString,
      },
      success: ManagementOperationDetailSchema,
      error: [refusal(401), refusal(404)],
    },
  ),
  HttpApiEndpoint.get("listCapabilities", "/v1/teams/:team_id/capabilities", {
    params: { team_id: Schema.NonEmptyString },
    success: CapabilityListSchema,
    error: [refusal(401), refusal(404)],
  }),
  HttpApiEndpoint.get(
    "getCapability",
    "/v1/teams/:team_id/capabilities/:capability",
    {
      params: {
        team_id: Schema.NonEmptyString,
        capability: Schema.NonEmptyString,
      },
      success: ManagementCapabilityDetailSchema,
      error: [refusal(401), refusal(404)],
    },
  ),
);

export const DuangManagementApi = HttpApi.make("duang-management")
  .add(teamsGroup)
  .add(teamCallsGroup)
  .add(connectionsGroup)
  .add(membersGroup)
  .add(catalogGroup)
  .annotate(OpenApi.Title, "duang management")
  .annotate(OpenApi.Version, "0.1.0");
