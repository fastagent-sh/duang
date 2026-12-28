import { expect, test } from "vitest";
import { Harness, useHarness } from "./support/harness";

const harness = useHarness();
test("the server serves no administration path itself", async () => {
  for (const h of [
    harness(),
    new Harness(harness().databaseURL, { password: true, extend: () => {} }),
  ]) {
    for (const path of [
      "/api/auth/admin/create-user",
      "/api/auth/admin/set-user-password",
      "/api/auth/admin/remove-user",
    ])
      expect((await h.post(path, {})).status, path).toBe(404);
    expect((await h.get("/api/auth/admin/list-users")).status).toBe(404);
  }
});
