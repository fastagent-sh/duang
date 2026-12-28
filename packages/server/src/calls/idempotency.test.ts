import { describe, expect, test } from "vitest";
import { fingerprintOf } from "./idempotency";

describe("request fingerprints", () => {
  test("requests that differ only in key order are the same request", async () => {
    const a = await fingerprintOf({
      operation: "hunter/email-finder",
      input: { domain: "reddit.com", full_name: "Jane Doe" },
      routing: { providers: ["a", "b"], fallback: true },
    });
    const b = await fingerprintOf({
      routing: { fallback: true, providers: ["a", "b"] },
      input: { full_name: "Jane Doe", domain: "reddit.com" },
      operation: "hunter/email-finder",
    });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  test("anything else that differs is a different request", async () => {
    const base = { input: { n: 1, tags: ["a", "b"], on: true } };
    const same = await fingerprintOf(base);
    for (const other of [
      { input: { n: "1", tags: ["a", "b"], on: true } },
      { input: { n: 1, tags: ["b", "a"], on: true } },
      { input: { n: 1, tags: ["a", "b"], on: false } },
      { input: { n: 1, tags: ["a", "b"], on: true, extra: null } },
      { input: { n: 1, tags: ["a", "b"] } },
      { input: { n: 2, tags: ["a", "b"], on: true } },
      { input: { n: 1, tags: ["a,b"], on: true } },
      { input: { n: 1, tags: ["a", "b"], on: true, "": 0 } },
    ])
      expect(await fingerprintOf(other)).not.toBe(same);
  });
});
