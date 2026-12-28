import { describe, expect, test } from "vitest";
import {
  type CursorBinding,
  cursorKey,
  openCursor,
  sealCursor,
} from "./cursor";

const secret = () => crypto.getRandomValues(new Uint8Array(32));
const binding: CursorBinding = [
  "operation_page",
  "team-1",
  "hunter/domain-search",
  "hunter",
  "abc123",
];
const set = { offset: 20, page_token: "tok/+=" };

describe("cursors", () => {
  test("open to what was sealed, for the same binding and key", async () => {
    const key = await cursorKey(secret());
    const token = await sealCursor(key, binding, set);
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(await openCursor(key, token, binding)).toEqual({
      kind: "valid",
      set,
    });
  });

  test("do not open for another team, operation, provider or query, or another key", async () => {
    const key = await cursorKey(secret());
    const token = await sealCursor(key, binding, set);
    for (const other of [
      ["operation_page", "team-2", "hunter/domain-search", "hunter", "abc123"],
      ["operation_page", "team-1", "hunter/email-finder", "hunter", "abc123"],
      ["operation_page", "team-1", "hunter/domain-search", "apollo", "abc123"],
      ["operation_page", "team-1", "hunter/domain-search", "hunter", "abc124"],
      // Another kind of page, with the same parts after it.
      ["call_list", "team-1", "hunter/domain-search", "hunter", "abc123"],
      // Parts that would only collide if the binding were joined without a separator.
      ["operation_page", "team-1hunter/domain-search", "", "hunter", "abc123"],
      // Fewer or more parts.
      ["operation_page", "team-1"],
      [...binding, ""],
    ])
      expect(await openCursor(key, token, other)).toEqual({ kind: "invalid" });
    expect(await openCursor(await cursorKey(secret()), token, binding)).toEqual(
      {
        kind: "invalid",
      },
    );
  });

  test("do not open once any part has been changed", async () => {
    const key = await cursorKey(secret());
    const token = await sealCursor(key, binding, set);
    const [payload = "", mac = ""] = token.split(".");
    const flip = (text: string, at: number) =>
      text.slice(0, at) + (text[at] === "A" ? "B" : "A") + text.slice(at + 1);
    for (const bad of [
      `${flip(payload, 3)}.${mac}`,
      `${payload}.${flip(mac, 3)}`,
      `${payload}.`,
      `.${mac}`,
      payload,
      `${payload}.${mac}.${mac}`,
      `${payload}.${mac}x`,
      `${payload}=.${mac}`,
      "",
      "not a cursor",
      `${payload}.${payload}`,
    ])
      expect(await openCursor(key, bad, binding)).toEqual({ kind: "invalid" });
  });
});
