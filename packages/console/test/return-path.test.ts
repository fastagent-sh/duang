import { expect, test } from "vitest";
import { returnPathOf, safeReturnPath, withNext } from "../src/lib/return-path";

test("safeReturnPath rejects external URLs, protocol-relative paths and backslashes", () => {
  for (const bad of [
    undefined,
    null,
    "",
    "https://evil.example/invitations/1",
    "http://evil.example/",
    "//evil.example/invitations/1",
    "/\\evil.example/invitations/1",
    "javascript:alert(1)",
    "invitations/1",
  ])
    expect(safeReturnPath(bad), String(bad)).toBeUndefined();

  expect(safeReturnPath("/invitations/inv_1")).toBe("/invitations/inv_1");
  expect(safeReturnPath("/oauth/consent?client_id=1")).toBe(
    "/oauth/consent?client_id=1",
  );
});

test("returnPathOf prefers ?next= over location.state.from and falls back to /", () => {
  expect(
    returnPathOf({
      search: "?next=%2Finvitations%2Finv_1",
      state: { from: { pathname: "/teams/t1" } },
    }),
  ).toBe("/invitations/inv_1");
  expect(
    returnPathOf({
      search: "?next=https%3A%2F%2Fevil.example",
      state: { from: { pathname: "/invitations/inv_2", search: "?a=1" } },
    }),
  ).toBe("/invitations/inv_2?a=1");
  expect(returnPathOf({ search: "", state: null })).toBe("/");
});

test("withNext preserves safe non-root paths and drops unsafe or root ones", () => {
  expect(withNext("/sign-up", "/invitations/inv_1")).toBe(
    "/sign-up?next=%2Finvitations%2Finv_1",
  );
  expect(withNext("/sign-in?error=oauth", "/invitations/inv_1")).toBe(
    "/sign-in?error=oauth&next=%2Finvitations%2Finv_1",
  );
  expect(withNext("/sign-up", "/")).toBe("/sign-up");
  expect(withNext("/sign-up", "//evil.example")).toBe("/sign-up");
});
