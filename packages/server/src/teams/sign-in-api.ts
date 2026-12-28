import { type Context, Hono } from "hono";
import type { SignInMethods } from "./sign-in";

/**
 * Only the Better Auth endpoints duang exposes are registered; plugin endpoints remain private.
 * `handler` answers a request the way Better Auth does, for the request's database.
 */
export function signInRoutes(
  handler: (
    context: Context,
  ) => Promise<(request: Request) => Promise<Response>>,
  methods: SignInMethods,
): Hono {
  const app = new Hono();
  const auth = async (context: Context) =>
    (await handler(context))(context.req.raw);
  if (methods.emailCode) {
    app.post("/api/auth/email-otp/send-verification-otp", auth);
    app.post("/api/auth/sign-in/email-otp", auth);
  }
  // Only signing in is served: accounts are made by an administrator.
  if (methods.password) {
    app.post("/api/auth/sign-in/email", auth);
    app.post("/api/auth/change-password", auth);
  }
  if (methods.github || methods.google)
    app.post("/api/auth/sign-in/social", auth);
  if (methods.github) app.get("/api/auth/callback/github", auth);
  if (methods.google) app.get("/api/auth/callback/google", auth);
  app.get("/api/auth/get-session", auth);
  app.post("/api/auth/sign-out", auth);
  return app;
}
