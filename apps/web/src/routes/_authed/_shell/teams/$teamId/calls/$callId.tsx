import { Moved } from "@duang-ai/console/pages";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/_authed/_shell/teams/$teamId/calls/$callId",
)({
  component: () => <Moved to="/activity" />,
});
