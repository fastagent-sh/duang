import { ChooseTeamPage } from "@duang-ai/console/pages";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/oauth/team")({
  component: ChooseTeamPage,
});
