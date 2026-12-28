import {
  ApprovalAnswerSchema,
  TeamOAuthAppBodySchema,
} from "@duang-ai/api/management";

// What the provider sent the member back with, as the console's page passes it on: a code, or the
// error the provider gave instead.
export const approvalAnswerBody = ApprovalAnswerSchema;
export const teamOAuthAppBody = TeamOAuthAppBodySchema;
