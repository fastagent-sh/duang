import { expect, test } from "vitest";
import { newToken, TOKEN_ALPHABET, TOKEN_LENGTH } from "./token";

test("a token is twelve characters that are not read for one another, and every character is used", () => {
  const tokens = Array.from({ length: 5000 }, newToken);
  const seen = new Set<string>();
  for (const token of tokens) {
    expect(token).toMatch(/^[a-hjkmnp-z2-9]{12}$/);
    for (const character of token) seen.add(character);
  }
  expect(TOKEN_LENGTH).toBe(12);
  expect([...seen].sort().join("")).toBe([...TOKEN_ALPHABET].sort().join(""));
  expect(new Set(tokens).size).toBe(tokens.length);
});
