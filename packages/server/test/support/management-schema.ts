import management from "@duang-ai/api/management-openapi";
import { contractValidator } from "./contract";

export type ManagementSchema =
  | "Team"
  | "TeamList"
  | "Key"
  | "KeyList"
  | "CreatedKey"
  | "GrantList"
  | "ConnectableProviderList"
  | "ProviderList"
  | "ProviderDetail"
  | "OperationDetail"
  | "CapabilityList"
  | "CapabilityDetail"
  | "ConnectionList"
  | "Connection"
  | "OpenedLink"
  | "MemberList"
  | "Member"
  | "Invitation"
  | "InvitationList"
  | "InvitationOffer"
  | "MailFailure"
  | "ConnectionLinkPage"
  | "OpenedApproval"
  | "ConnectionApproval"
  | "CallList"
  | "CallDetail"
  | "CustomProvider"
  | "OpenApiImport"
  | "Refusal";

export const validateManagement =
  contractValidator<ManagementSchema>(management);
