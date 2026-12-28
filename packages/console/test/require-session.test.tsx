// @vitest-environment happy-dom
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { RequireSession } from "../src/session/require-session";
import { createQueryClient } from "../src/session/session-queries";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

// Regression: the guard read the location of the pending navigation, so it sent the person on from
// /sign-in to /sign-in?next=/sign-in, and on, in a synchronous loop that froze the page.
test("a signed-out person on a guarded page is sent to sign in once, with where they were going", async () => {
  vi.stubGlobal("fetch", async () => Response.json(null));

  const history = createMemoryHistory({
    initialEntries: ["/teams/t1/calls"],
  });
  // A runaway guard is cut off after a few steps, so it fails the assertion instead of the worker.
  const sent: string[] = [];
  for (const method of ["push", "replace"] as const) {
    const original = history[method];
    history[method] = (path, state, options) => {
      sent.push(path);
      if (sent.length <= 5) original(path, state, options);
    };
  }

  const root = createRootRoute({ component: Outlet });
  const authed = createRoute({
    getParentRoute: () => root,
    id: "authed",
    component: RequireSession,
  });
  const calls = createRoute({
    getParentRoute: () => authed,
    path: "/teams/$teamId/calls",
    component: () => <p>calls</p>,
  });
  const signIn = createRoute({
    getParentRoute: () => root,
    path: "/sign-in",
    component: () => <p>sign in</p>,
  });
  const router = createRouter({
    routeTree: root.addChildren([authed.addChildren([calls]), signIn]),
    history,
  });

  const container = document.createElement("div");
  document.body.append(container);
  const view = createRoot(container);
  await act(async () => {
    view.render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  await vi.waitFor(() => expect(container.textContent).toBe("sign in"));

  expect(sent).toEqual(["/sign-in?next=%2Fteams%2Ft1%2Fcalls"]);
  act(() => view.unmount());
});
