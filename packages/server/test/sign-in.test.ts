import { expect, test } from "vitest";
import { useHarness } from "./support/harness";

const harness = useHarness();

test("a code that was used cannot sign anyone in again", async () => {
  const h = harness();
  const email = "replay@example.test";
  await h.requestCode(email);
  const code = h.latestCode(email);
  expect((await h.signInWithCode(email, code)).status).toBe(200);
  const replay = await h.signInWithCode(email, code);
  expect(replay.status).toBe(400);
  expect(await replay.json()).toMatchObject({ code: "INVALID_OTP" });
});

test("three wrong codes exhaust the code, and the right one is then refused", async () => {
  const h = harness();
  const email = "guess@example.test";
  await h.requestCode(email);
  const code = h.latestCode(email);
  const wrong = code === "000000" ? "111111" : "000000";
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await h.signInWithCode(email, wrong);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "INVALID_OTP" });
  }
  const refused = await h.signInWithCode(email, code);
  expect(refused.status).toBe(403);
  expect(await refused.json()).toMatchObject({ code: "TOO_MANY_ATTEMPTS" });
});

test("a client cannot pick the address its sign-in attempts are counted under", async () => {
  const h = harness();
  const email = "pick@example.test";
  await h.requestCode(email);
  const wrong = h.latestCode(email) === "000000" ? "111111" : "000000";
  const address = h.address();
  // The header Better Auth counts by is the server's own: a client writing it changes nothing.
  const asAnother = (n: number) => ({
    address,
    headers: { "x-duang-client-address": `198.51.100.${n}` },
  });
  for (let attempt = 0; attempt < 3; attempt++)
    expect(
      (await h.signInWithCode(email, wrong, asAnother(attempt))).status,
    ).toBe(400);
  expect((await h.signInWithCode(email, wrong, asAnother(9))).status).toBe(429);
});

test("sign-in attempts are rate limited per client address", async () => {
  const h = harness();
  const email = "limit@example.test";
  await h.requestCode(email);
  const code = h.latestCode(email);
  const wrong = code === "000000" ? "111111" : "000000";
  const address = h.address();
  for (let attempt = 0; attempt < 3; attempt++)
    expect((await h.signInWithCode(email, wrong, { address })).status).toBe(
      400,
    );
  expect((await h.signInWithCode(email, wrong, { address })).status).toBe(429);
  // Another address is a different client and is not limited by the first one.
  expect((await h.signInWithCode("other@example.test", wrong)).status).not.toBe(
    429,
  );
});
