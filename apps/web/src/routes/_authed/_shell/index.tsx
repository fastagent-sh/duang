import { TeamRedirectPage } from "@duang-ai/console/pages";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/_shell/")({
  component: TeamRedirectPage,
});
