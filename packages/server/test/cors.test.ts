import { expect, test } from "vitest";
import { settings, useHarness } from "./support/harness";

const harness = useHarness();
const CONSOLE = settings.appOrigin;
const call = (method: string, path: string, headers: Record<string, string>) =>
  harness().handle(new Request(settings.baseURL + path, { method, headers }));

// The console of this deployment is at another origin than the server, so its pages call the
// server across origins, with the person's cookie. Only that origin may.
test("the console's origin may call the server with its cookie, and no other origin may", async () => {
  const asked = await call("OPTIONS", "/v1/teams", {
    origin: CONSOLE,
    "access-control-request-method": "POST",
    "access-control-request-headers": "content-type",
  });
  expect(asked.status).toBeLessThan(300);
  expect(asked.headers.get("access-control-allow-origin")).toBe(CONSOLE);
  expect(asked.headers.get("access-control-allow-credentials")).toBe("true");
  expect(asked.headers.get("access-control-allow-headers")).toContain(
    "content-type",
  );

  const answered = await call("GET", "/api/auth/get-session", {
    origin: CONSOLE,
  });
  expect(answered.headers.get("access-control-allow-origin")).toBe(CONSOLE);
  expect(answered.headers.get("access-control-allow-credentials")).toBe("true");

  // An origin the request claims is not allowed: the answer is not that origin, and it is not
  // everyone. A browser at another origin than the console's refuses what it is given.
  for (const claimed of ["https://evil.example", "null"]) {
    const refused = await call("GET", "/api/auth/get-session", {
      origin: claimed,
    });
    const allowed = refused.headers.get("access-control-allow-origin");
    expect(allowed).not.toBe(claimed);
    expect(allowed).not.toBe("*");
  }
});

// A marketing site beside the console shows who is signed in, so it is served as the console is:
// its origin may call with the cookie, and a request that changes something from it is not refused
// as foreign.
test("an additional origin is served as the console's is", async () => {
  const [site] = settings.additionalOrigins;
  if (site === undefined) throw new Error("Expected an additional origin");
  const answered = await call("GET", "/api/auth/get-session", { origin: site });
  expect(answered.headers.get("access-control-allow-origin")).toBe(site);
  expect(answered.headers.get("access-control-allow-credentials")).toBe("true");

  const changed = await call("POST", "/v1/teams", {
    origin: site,
    "content-type": "application/json",
  });
  expect(changed.status).not.toBe(403);
});
