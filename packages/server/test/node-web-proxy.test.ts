import { expect, test } from "vitest";
import { isServerPath, webProxy } from "../src/node/web-proxy";

test("server paths stay on the host and page paths forward to web origin", async () => {
  for (const path of [
    "/api",
    "/api/auth/session",
    "/v1/teams",
    "/mcp",
    "/.well-known/oauth-authorization-server",
    "/healthz",
  ]) {
    expect(isServerPath(path), path).toBe(true);
  }
  for (const path of ["/", "/sign-in", "/teams/t1", "/assets/app.js"]) {
    expect(isServerPath(path), path).toBe(false);
  }

  let forwardedUrl = "";
  let forwardedHost = "";
  let forwardedProto = "";
  let forwardedCookie = "";
  const proxy = webProxy("http://web:3001", {
    fetch: async (input, init) => {
      forwardedUrl = String(input);
      const headers = new Headers(init?.headers);
      forwardedHost = headers.get("x-forwarded-host") ?? "";
      forwardedProto = headers.get("x-forwarded-proto") ?? "";
      forwardedCookie = headers.get("cookie") ?? "";
      return new Response("<html>ok</html>", {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "set-cookie": "duang_locale=zh-cn; Path=/",
        },
      });
    },
  });

  expect(
    await proxy(new Request("https://duang.example.com/v1/teams")),
  ).toBeUndefined();

  const response = await proxy(
    new Request("https://duang.example.com/teams/t1?tab=agents", {
      headers: { cookie: "session=abc" },
    }),
  );
  expect(response?.status).toBe(200);
  expect(await response?.text()).toBe("<html>ok</html>");
  expect(forwardedUrl).toBe("http://web:3001/teams/t1?tab=agents");
  expect(forwardedHost).toBe("duang.example.com");
  expect(forwardedProto).toBe("https");
  expect(forwardedCookie).toBe("session=abc");
  expect(response?.headers.get("set-cookie")).toBe(
    "duang_locale=zh-cn; Path=/",
  );
});

test("unreachable web origin fails visibly with 502", async () => {
  const proxy = webProxy("http://web:3001", {
    fetch: async () => {
      throw new Error("ECONNREFUSED");
    },
  });
  const response = await proxy(new Request("http://localhost:3000/"));
  expect(response?.status).toBe(502);
  expect(await response?.json()).toEqual({ error: "web_unavailable" });
});
