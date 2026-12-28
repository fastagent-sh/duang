import { DEVELOPERS, FirstTab } from "@duang-ai/console/pages";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/_authed/_shell/teams/$teamId/developers/",
)({
  component: () => <FirstTab section={DEVELOPERS} />,
});
