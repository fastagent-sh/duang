import { type Context, Hono } from "hono";

const ENDED = new Set(["grant_requires_member", "grant_requires_approval"]);

/** Whether the database refused to give a token because what it would stand on has ended. */
function endedGrant(error: unknown): boolean {
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause)
    if (
      "constraint" in cause &&
      typeof cause.constraint === "string" &&
      ENDED.has(cause.constraint)
    )
      return true;
  return false;
}

/**
 * The part of Better Auth's OAuth provider that duang serves, and no more: what an MCP client uses
 * to register, to send a person to approve it, and to trade the approval for tokens; and what the
 * console's pages use to carry the person through it. Everything else the plugin has stays
 * private, as the rest of Better Auth's endpoints do.
 */
export function grantRoutes(
  handler: (
    context: Context,
  ) => Promise<(request: Request) => Promise<Response>>,
): Hono {
  const app = new Hono();
  const auth = async (context: Context) =>
    (await handler(context))(context.req.raw);

  // Clients find the rest from this document, and it is served where the issuer's name puts it.
  app.get("/.well-known/oauth-authorization-server/api/auth", auth);
  app.post("/api/auth/oauth2/register", auth);
  app.get("/api/auth/oauth2/authorize", auth);
  app.post("/api/auth/oauth2/token", async (context) => {
    try {
      return await auth(context);
    } catch (error) {
      // An approval that was withdrawn between the code and its use, or a person who left, is the
      // client's grant being no good, and is answered as that is.
      if (!endedGrant(error)) throw error;
      return context.json(
        {
          error: "invalid_grant",
          error_description: "The approval has been withdrawn",
        },
        400,
      );
    }
  });
  app.post("/api/auth/oauth2/revoke", auth);

  // The console's: the team the person chooses, what the page says is being asked, and the
  // person's answer.
  app.post("/api/auth/oauth2/choose-team", auth);
  app.get("/api/auth/oauth2/public-client", auth);
  app.post("/api/auth/oauth2/continue", auth);
  app.post("/api/auth/oauth2/consent", auth);
  return app;
}
