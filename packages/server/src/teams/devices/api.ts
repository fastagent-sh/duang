import { type Context, Hono } from "hono";

/**
 * The part of Better Auth's device authorization that duang serves, and no more: what a command
 * line uses to ask, to wait and to be given its key, and what the console's page uses to show a
 * person the request and take their answer. Better Auth's own approval and its session-token
 * redemption stay private, as the rest of its endpoints do.
 */
export function deviceRoutes(
  handler: (
    context: Context,
  ) => Promise<(request: Request) => Promise<Response>>,
): Hono {
  const app = new Hono();
  const auth = async (context: Context) =>
    (await handler(context))(context.req.raw);

  // The command line's.
  app.post("/api/auth/device/code", auth);
  app.post("/api/auth/device/key", auth);

  // The console's: what is being asked, and the person's answer.
  app.get("/api/auth/device", auth);
  app.post("/api/auth/device/authorize", auth);
  app.post("/api/auth/device/deny", auth);
  return app;
}
