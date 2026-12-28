import { expect, test } from "vitest";
import { profileImageOf } from "../src/lib/profile-image";

test("profile photos can load only from the HTTPS sign-in avatar hosts", () => {
  for (const photo of [
    "https://lh3.googleusercontent.com/a/photo=s96-c",
    "https://avatars.githubusercontent.com/u/1?v=4",
  ])
    expect(profileImageOf(photo)).toBe(photo);

  for (const photo of [
    undefined,
    null,
    "",
    "/api/auth/get-session",
    "https://lh3.googleusercontent.com.example.test/photo",
    "https://other.googleusercontent.com/photo",
    "http://lh3.googleusercontent.com/photo",
    "https://lh3.googleusercontent.com:8080/photo",
    "https://name@lh3.googleusercontent.example/photo",
    "blob:https://lh3.googleusercontent.com/id",
  ])
    expect(profileImageOf(photo), String(photo)).toBeUndefined();
});
