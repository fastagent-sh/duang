import { AcceptInvitationPage } from "@duang-ai/console/pages";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/invitations/$invitationId")({
  component: AcceptInvitationPage,
});
