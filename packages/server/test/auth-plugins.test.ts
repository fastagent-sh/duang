import type { BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint, createAuthMiddleware } from "better-auth/api";
import { expect, test } from "vitest";
import { Harness, settings, useHarness } from "./support/harness";

const harness = useHarness();

// A deployment reports sign-ins, and what happens in a team, to a service it uses, with a Better
// Auth plugin. Without the plugin reaching Better Auth, nothing is reported and nothing says so.
test("a plugin the deployment adds sees what Better Auth does, and its endpoints are not served", async () => {
  const seen: string[] = [];
  const deployment = new Harness(harness().databaseURL, {
    authPlugins: () => [
      {
        id: "report",
        hooks: {
          after: [
            {
              matcher: () => true,
              handler: createAuthMiddleware(async (context) => {
                seen.push(context.path);
              }),
            },
          ],
        },
        endpoints: {
          leak: createAuthEndpoint(
            "/report/leak",
            { method: "GET" },
            async () => ({ leaked: true }),
          ),
        },
      } satisfies BetterAuthPlugin,
    ],
  });

  const person = await deployment.person();
  await deployment.post(
    "/v1/teams",
    { name: "Team" },
    { cookie: person.cookie },
  );
  expect(seen).toContain("/sign-in/email-otp");
  expect(seen).toContain("/organization/create");

  const asked = await deployment.handle(
    new Request(`${settings.baseURL}/api/auth/report/leak`),
  );
  expect(asked.status).toBe(404);
});

// A plugin whose endpoints are for a service the deployment uses, such as an administration
// console that calls them, has them answered only where the deployment names them.
test("a deployment serves an endpoint of its plugin where it names it, and no other", async () => {
  const deployment = new Harness(harness().databaseURL, {
    authPlugins: () => [
      {
        id: "report",
        endpoints: {
          answer: createAuthEndpoint(
            "/report/answer",
            { method: "GET" },
            async () => ({ answered: true }),
          ),
          other: createAuthEndpoint(
            "/other/answer",
            { method: "GET" },
            async () => ({ answered: true }),
          ),
        },
      } satisfies BetterAuthPlugin,
    ],
    extend: (server) =>
      server.app.all("/api/auth/report/*", (context) =>
        server.answerAuth(context),
      ),
  });

  const named = await deployment.handle(
    new Request(`${settings.baseURL}/api/auth/report/answer`),
  );
  expect(named.status).toBe(200);
  expect(await named.json()).toEqual({ answered: true });
  const unnamed = await deployment.handle(
    new Request(`${settings.baseURL}/api/auth/other/answer`),
  );
  expect(unnamed.status).toBe(404);
});
