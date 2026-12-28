import { afterEach, expect, test, vi } from "vitest";
import { fetchSession } from "../src/session/session-requests";

afterEach(() => vi.unstubAllGlobals());

test("the signed-in profile keeps the provider photo and tolerates older responses without one", async () => {
  const user = { id: "person", email: "person@example.test", name: "Person" };
  const image = "https://lh3.googleusercontent.com/a/photo=s96-c";
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ user: { ...user, image } }))
    .mockResolvedValueOnce(Response.json({ user }));
  vi.stubGlobal("fetch", fetch);

  expect((await fetchSession())?.user.image).toBe(image);
  expect((await fetchSession())?.user.image).toBeNull();
});
