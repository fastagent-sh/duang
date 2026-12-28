import { ConnectPage } from "@duang-ai/console/pages";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/connect/$token")({
  component: ConnectPage,
});
