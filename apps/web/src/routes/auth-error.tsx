import { AuthErrorPage } from "@duang-ai/console/pages";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/auth-error")({
  component: AuthErrorPage,
});
