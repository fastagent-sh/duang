import { CreateTeamPage } from "@duang-ai/console/pages";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/_shell/teams/new")({
  component: CreateTeamPage,
});
