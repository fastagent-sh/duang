import type { Server } from "@duang-ai/server";

/**
 * The account administration a self-hosted deployment serves to its administrators. Acting as
 * someone else is not among them, and the administrator's role could not do it anyway.
 */
const PATHS = {
  GET: ["list-users", "get-user"],
  POST: [
    "create-user",
    "set-user-password",
    "set-role",
    "ban-user",
    "unban-user",
    "revoke-user-sessions",
    "remove-user",
  ],
} as const;

export function serveAdministration(server: Server): void {
  const { administer } = server;
  if (administer === undefined)
    throw new Error("The server was built without administrators");
  for (const path of PATHS.GET)
    server.app.get(`/api/auth/admin/${path}`, (context) => administer(context));
  for (const path of PATHS.POST)
    server.app.post(`/api/auth/admin/${path}`, (context) =>
      administer(context),
    );
}
