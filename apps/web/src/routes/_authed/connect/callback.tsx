import { ConnectCallbackPage } from "@duang-ai/console/pages";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/connect/callback")({
  component: ConnectCallbackPage,
});
